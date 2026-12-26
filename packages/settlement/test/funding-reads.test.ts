import test from "node:test";
import assert from "node:assert/strict";
import { padHex } from "viem";
import { INVENTORY, MAX_CASH, PHASE, validateFunding } from "../src/index.ts";
import { balance, funding, IMPLEMENTATION, requireToken, USDC, WRAPPER } from "../src/token.ts";
import { client, controller, handle, registrar, type Batch } from "./read-fixtures.ts";

test("incomplete funding and malformed decrypted balances stop a payment", async () => {
  const rpc = client({ multicall: async () => [1n, 1n], readContract: async () => handle(9) });
  await assert.rejects(funding(rpc, registrar, controller), /incomplete/);
  for (const values of [[], [0n, 2n], [1n << 64n], [-1n]]) {
    await assert.rejects(balance(rpc, { decrypt: async () => values }, registrar), /incomplete/);
  }
});

test("funding reads exact six-decimal USDC amounts for the registrar and controller", async () => {
  const rpc = client({
    multicall: async ({ allowFailure, contracts }: Batch) => {
      assert.equal(allowFailure, false);
      assert.deepEqual(
        contracts.map(({ address, functionName, args }) => [address, functionName, args]),
        [
          [USDC, "balanceOf", [registrar]],
          [USDC, "allowance", [registrar, controller]],
          [USDC, "maxMintAmount", undefined],
        ],
      );
      return [1_000_001n, 1n, 999_999n];
    },
  });
  assert.deepEqual(await funding(rpc, registrar, controller), {
    cash: 1_000_001n,
    allowance: 1n,
    mintLimit: 999_999n,
  });
  await assert.rejects(
    funding(client({ getChainId: async () => 56 }), registrar, controller),
    /chain 97/,
  );
  await assert.rejects(
    funding(
      client({
        multicall: async () => {
          throw Error("allowance unavailable");
        },
      }),
      registrar,
      controller,
    ),
    /allowance unavailable/,
  );
});

test("funding validation accepts the last cash atom only for the last share and only in Pending", () => {
  const unit = 1_000_000n;
  assert.equal(INVENTORY, 800_000n * unit);
  assert.equal(MAX_CASH, 1_000_000n * unit);
  for (const phase of PHASE) {
    const data = { phase, pending: 1n, cash: MAX_CASH - 1n };
    if (phase !== "Pending") {
      assert.throws(() => validateFunding(data, 1n, 1n), /Wait until/);
      continue;
    }
    validateFunding(data, 1n, 1n);
    assert.throws(() => validateFunding({ ...data, pending: 2n }, 1n, 1n), /Leave cash capacity/);
    assert.throws(() => validateFunding(data, -1n, 1n), /shares/);
    for (const cash of [-1n, 2n])
      assert.throws(() => validateFunding(data, 1n, cash), /lifetime cap/);
  }
});

test("wrapper and asset must both use six decimals; capacity includes the final atom", async () => {
  function token(wrapperDecimals: number, assetDecimals: number) {
    return client({
      getBlockNumber: async () => 55n,
      getStorageAt: async () => padHex(IMPLEMENTATION, { size: 32 }),
      multicall: async ({ contracts, blockNumber, allowFailure }: Batch) => {
        assert.equal(blockNumber, 55n);
        assert.equal(allowFailure, false);
        if (contracts[0].functionName === "isBlocked") {
          assert.deepEqual(
            contracts.map((c) => c.args),
            [[registrar], [controller]],
          );
          return [false, false];
        }
        const fields: Record<string, unknown> = {
          underlying: USDC,
          rate: 1n,
          confidentialProtocolId: 10_001n,
          paused: false,
          observers: [],
          inferredTotalSupply: 999_999n,
          maxTotalSupply: 1_000_000n,
          maxMintAmount: 10n,
        };
        return contracts.map(({ functionName, address }) =>
          functionName === "decimals"
            ? address === WRAPPER
              ? wrapperDecimals
              : assetDecimals
            : fields[functionName],
        );
      },
    });
  }
  const accounts = [registrar, controller];
  assert.equal((await requireToken(token(6, 6), accounts, 1n)).capacity, 1n);
  await assert.rejects(requireToken(token(6, 6), accounts, 2n), /cannot accept/);
  for (const [wrapper, asset] of [
    [5, 6],
    [7, 6],
    [6, 5],
    [6, 7],
  ]) {
    await assert.rejects(requireToken(token(wrapper, asset), accounts, 1n), /configuration/);
  }
});
