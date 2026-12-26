import assert from "node:assert/strict";
import test from "node:test";
import { createPublicClient, custom, numberToHex, toFunctionSelector } from "viem";
import { verifySnapshots } from "../src/archive.ts";
import { records, verifyArchive } from "../src/index.ts";

test("archive rejects wrong network or missing request evidence before eth_call", async () => {
  for (const chain of ["0x61", "0x38"]) {
    const calls: string[] = [];
    const client = createPublicClient({
      transport: custom({
        async request({ method }) {
          calls.push(method);
          return method === "eth_chainId" ? chain : null;
        },
      }),
    });
    await assert.rejects(
      verifyArchive(client, "combined"),
      chain === "0x61" ? /network/ : /receipt/,
    );
    assert.ok(!calls.includes("eth_call"));
  }
});

test("read both views at every BSC boundary and reject a later one-atom discrepancy", async () => {
  const [a, first, b, second, payment] = records.combined;
  const partial = 1n + first.cash!;
  const available = partial + second.cash!;
  const states = [
    [1n, 0n],
    [1n, a.shares],
    [partial, 0n],
    [partial, b.shares],
    [available, 0n],
    [84n, 0n],
  ];
  const controller = numberToHex(17n, { size: 20 });
  const cash = toFunctionSelector("maxWithdraw(address)");
  const pending = toFunctionSelector("pendingRedeemRequest(uint256,address)");
  const word = (n: bigint) => numberToHex(n, { size: 32 });
  const calls = new Set<string>();
  const client = createPublicClient({
    transport: custom({
      retryCount: 0,
      async request({ method, params }) {
        assert.equal(method, "eth_call");
        const [{ data, to }, height] = params;
        assert.equal(to, "0xcbafe61d84c6fb88252a6adf1c9cb0b9d029cb99");
        const block = BigInt(height);
        const index = records.combined.findIndex(
          (e) => e.block === block || e.block === block + 1n,
        );
        const row = index + Number(block === records.combined[index].block);
        const isCash = data === cash + word(17n).slice(2);
        if (!isCash) assert.equal(data, pending + word(0n).slice(2) + word(17n).slice(2));
        calls.add(`${height}:${data}`);
        return word(states[row][isCash ? 0 : 1]);
      },
    }),
  });
  const run = () => verifySnapshots(client, "combined", [controller]);
  assert.deepEqual(await run(), {
    kind: "combined",
    openingCash: 1n,
    creditedCash: available - 1n,
    beforeWithdrawal: available,
    withdrawnCash: payment.cash,
    afterWithdrawal: 84n,
    pendingShares: 0n,
    closingCash: 84n,
    closingPendingShares: 0n,
  });
  assert.equal(calls.size, 20);
  states[5][0] = 85n;
  await assert.rejects(run(), /95262907/);
});
