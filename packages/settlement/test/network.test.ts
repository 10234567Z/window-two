import assert from "node:assert/strict";
import test, { type TestContext } from "node:test";
import {
  toHex,
  TransactionReceiptNotFoundError,
  zeroHash,
  type EIP1193Parameters,
  type PublicRpcSchema,
} from "viem";
import { network, RPCS } from "../src/network.ts";
import { trialWallet } from "../src/preflight.ts";
import { WRAPPER } from "../src/token.ts";

const hash = toHex(1, { size: 32 });
const urls = RPCS.map((url) => new URL(url).href);

function providers(t: TestContext, reply: (index: number, id: number) => Response) {
  const calls: Array<{ url: string; method: string; params: unknown }> = [];
  t.mock.method(globalThis, "fetch", async (url: string, init: RequestInit) => {
    const { method, params, id } = JSON.parse(String(init.body));
    calls.push({ url: new URL(url).href, method, params });
    return reply(calls.length - 1, id);
  });
  return calls;
}

const ok = (id: number, result: unknown) => Response.json({ id, jsonrpc: "2.0", result });

test("an unavailable node and an unindexed receipt do not hide a mined transaction", async (t) => {
  const receipt = { transactionHash: hash, blockNumber: "0x7", status: "0x1", logs: [] };
  const calls = providers(t, (index, id) => {
    if (index === 0) throw new TypeError("Network unavailable");
    return ok(id, index === 1 ? null : receipt);
  });
  const result = await network().getTransactionReceipt({ hash });
  assert.equal(result.blockNumber, 7n);
  assert.equal(result.status, "success");
  assert.deepEqual(
    calls,
    urls.slice(0, 3).map((url) => ({ url, method: "eth_getTransactionReceipt", params: [hash] })),
  );
});

test("missing transaction, block and storage reads retry the same parameters", async (t) => {
  const results = [{ hash }, { number: "0x7", transactions: [hash] }, zeroHash];
  const calls = providers(t, (i, id) => ok(id, i % 2 ? results[Math.floor(i / 2)] : null));
  const client = network();
  const queries: EIP1193Parameters<PublicRpcSchema>[] = [
    { method: "eth_getTransactionByHash", params: [hash] },
    { method: "eth_getBlockByNumber", params: ["0x7", false] },
    { method: "eth_getStorageAt", params: [WRAPPER, zeroHash, "0x7"] },
  ];
  for (const [i, query] of queries.entries()) {
    assert.deepEqual(await client.request(query), results[i]);
    assert.deepEqual(
      calls.slice(-2),
      urls.slice(0, 2).map((url) => ({ url, ...query })),
    );
  }
});

test("a pending receipt stays pending when no provider has it", async (t) => {
  const calls = providers(t, (_, id) => ok(id, null));
  await assert.rejects(network().getTransactionReceipt({ hash }), TransactionReceiptNotFoundError);
  assert.deepEqual(
    calls.map((call) => call.url),
    urls,
  );
});

test("pruned storage and a rate limit fall back without changing the block or slot", async (t) => {
  const calls = providers(t, (i, id) => {
    if (i < urls.length - 1)
      return Response.json({
        jsonrpc: "2.0",
        id,
        error: { code: -32000, message: "missing trie node" },
      });
    if (i === urls.length - 1) return new Response("Too many requests", { status: 429 });
    return ok(id, hash);
  });
  const word = await network().getStorageAt({ address: WRAPPER, slot: zeroHash, blockNumber: 7n });
  assert.equal(word, hash);
  const expected = [
    ...urls.slice(0, -1),
    "https://bsc-testnet.rpc.sentio.xyz/",
    "https://bsc-testnet.drpc.org/",
  ];
  assert.deepEqual(
    calls,
    expected.map((url) => ({
      url,
      method: "eth_getStorageAt",
      params: [WRAPPER, zeroHash, "0x7"],
    })),
  );
});

test("a reverted receipt or an unexpected storage word is conclusive", async (t) => {
  const calls = providers(t, (i, id) =>
    ok(id, i === 0 ? { transactionHash: hash, status: "0x0", logs: [] } : zeroHash),
  );
  const client = network();
  assert.equal((await client.getTransactionReceipt({ hash })).status, "reverted");
  assert.equal(
    await client.getStorageAt({ address: WRAPPER, slot: hash, blockNumber: 7n }),
    zeroHash,
  );
  assert.deepEqual(
    calls.map((call) => call.url),
    [urls[0], urls[0]],
  );
});

test("a lost broadcast response never sends the signed transaction to another node", async (t) => {
  const calls = providers(t, () => {
    throw new TypeError("Connection dropped");
  });
  await assert.rejects(network().sendRawTransaction({ serializedTransaction: "0x1234" }));
  assert.deepEqual(calls, [{ url: urls[0], method: "eth_sendRawTransaction", params: ["0x1234"] }]);
});

test("disposable wallets share chain checks and cannot broadcast through their transport", async (t) => {
  const calls = providers(t, (i, id) => {
    if (!i) throw new TypeError("Primary unavailable");
    return ok(id, "0x61");
  });
  const client = network();
  const wallet = trialWallet(client);
  assert.notEqual(wallet.account.address, trialWallet(client).account.address);
  assert.deepEqual(await wallet.getAddresses(), [wallet.account.address]);
  assert.equal(await wallet.getChainId(), 97);
  await assert.rejects(wallet.request({ method: "eth_sendRawTransaction", params: ["0x1234"] }));
  assert.deepEqual(
    calls.map(({ url, method }) => [url, method]),
    [
      [urls[0], "eth_chainId"],
      [urls[1], "eth_chainId"],
    ],
  );
});
