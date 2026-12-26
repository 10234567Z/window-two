import assert from "node:assert/strict";
import { chmodSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test, { type TestContext } from "node:test";
import { keccak256, parseTransaction, toHex, type Hex, type PublicClient } from "viem";
import { initialize, loadAccounts, Participants } from "../src/accounts.ts";
import { budget, execute, lock, recorded } from "../src/journal.ts";

function setup(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), "window-two-wallets-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const from = initialize(root);
  const accounts = loadAccounts(root);
  const step = "main-test";
  const blockHash = toHex(123, { size: 32 });
  const position = { from, blockNumber: 10n, blockHash, transactionIndex: 0 };
  const state = {
    sends: 0,
    chain: 97,
    pending: 0,
    dropped: false,
    canonical: true,
    hash: "" as Hex,
    status: "success",
  };
  let tx;
  const provider = {
    chain: { id: 97 },
    getChainId: async () => state.chain,
    getGasPrice: async () => 100_000_000n,
    getBalance: async () => 1_000_000_000_000_000n,
    getTransactionCount: async ({ blockTag }: { blockTag: string }) =>
      blockTag === "pending" ? state.pending : 0,
    estimateGas: async () => 50_000n,
    sendRawTransaction: async ({ serializedTransaction: raw }: { serializedTransaction: Hex }) => {
      state.sends++;
      state.hash = keccak256(raw);
      assert.equal(recorded(step, root)?.hash, state.hash);
      tx = { ...parseTransaction(raw), ...position, hash: state.hash };
      if (state.dropped) throw Error("Response lost");
      return state.hash;
    },
    waitForTransactionReceipt: async () => ({
      ...position,
      status: state.status,
      transactionHash: state.hash,
      gasUsed: 40_000n,
    }),
    getTransaction: async () => ({ ...tx!, input: "0xabcd", nonce: 0, value: 0n }),
    getBlock: async () => ({
      number: 10n,
      hash: blockHash,
      transactions: state.canonical ? [state.hash] : [],
    }),
    getBlockNumber: async () => 11n,
  };
  const people = new Participants(provider as unknown as PublicClient, accounts);
  const signer = people.sender("issuer");
  // Sign with the real local account, but never query the network.
  signer.wallet.getChainId = async () => 97;
  const make = async () => ({ to: people.address("a"), data: "0xabcd" as const });
  const run = (broadcast = true) => execute(step, signer, make, { root, broadcast });
  return { step, root, signer, from, state, run, make, people };
}

test("only distinct test wallets are generated, never overwritten or loaded from a shared file", (t) => {
  const { people, root, from } = setup(t);
  assert.equal(people.address("issuer"), from);
  assert.equal(
    new Set([
      ...people.roster("main"),
      ...people.roster("control"),
      ...people.roster("concentrated"),
    ]).size,
    12,
  );
  assert.throws(() => initialize(root), /EEXIST/);
  const file = join(root, "testnet-97.json");
  chmodSync(file, 0o640);
  assert.throws(() => loadAccounts(root), /owner-only/);
  chmodSync(file, 0o600);
  const data = JSON.parse(readFileSync(file, "utf8"));
  writeFileSync(file, JSON.stringify({ ...data, d: data.b }));
  assert.throws(() => loadAccounts(root), /duplicate/);
});

test("a second process cannot acquire the issuer lock during a run", (t) => {
  const { root } = setup(t);
  const release = lock(root);
  assert.throws(() => lock(root), /EEXIST/);
  release();
  lock(root)();
  assert.throws(() => recorded("../evil", root), /label/);
});

test("no opt-in, another chain or a pending nonce stops before signing", async (t) => {
  const { state, root, step, run, signer, make } = setup(t);
  await assert.rejects(run(false), /disabled/);
  state.chain = 56;
  await assert.rejects(run(), /97/);
  state.chain = 97;
  state.pending = 1;
  await assert.rejects(run(), /nonce/);
  await assert.rejects(
    execute(step, signer, make, { root, broadcast: true, topUp: 1n }),
    /Only a test wallet/,
  );
  assert.equal(recorded(step, root), undefined);
  assert.equal(state.sends, 0);
});

test("a lost response recovers by hash with no new signature or submission", async (t) => {
  const { state, run, step, root } = setup(t);
  state.dropped = true;
  await assert.rejects(run(), /Response lost/);
  assert.deepEqual(Object.keys(recorded(step, root)!).sort(), [
    "dataHash",
    "from",
    "hash",
    "nonce",
    "to",
    "value",
  ]);
  const result = await run(false);
  assert.equal(result.transactionHash, state.hash);
  assert.equal(state.sends, 1);
  state.canonical = false;
  await assert.rejects(run(), /Review transaction/);
  assert.equal(state.sends, 1);
});

test("a mined revert cannot be treated as a successful or unsent step", async (t) => {
  const { state, run } = setup(t);
  state.status = "reverted";
  await assert.rejects(run(), /Review transaction/);
  await assert.rejects(run(), /Review transaction/);
  assert.equal(state.sends, 1);
});

test("a lagging height gets one read retry for the identical receipt without a new send", async (t) => {
  const { state, run, signer } = setup(t);
  let reads = 0;
  signer.client.getBlockNumber = async () => (reads++ ? 13n : 10n);
  await run();
  assert.equal(reads, 2);
  assert.equal(state.sends, 1);
  signer.client.getBlockNumber = async () => 10n;
  await assert.rejects(run(), /confirmation height/);
  assert.equal(state.sends, 1);
  const wait = signer.client.waitForTransactionReceipt;
  signer.client.waitForTransactionReceipt = async (args) => ({
    ...(await wait(args)),
    blockHash: args.confirmations === 4 ? toHex(999, { size: 32 }) : toHex(123, { size: 32 }),
  });
  await assert.rejects(run(), /confirmation height/);
  assert.equal(state.sends, 1);
});

test("apply fee, balance and gas-funding limits before any signature", () => {
  const p = 100_000_000n;
  assert.equal(budget(21_000n, p, 36_250n * p + 100n, 100n), 36_250n);
  assert.throws(() => budget(21_000n, p, 36_250n * p - 1n), /needs/);
  assert.throws(() => budget(21_000n, 300_000_001n, 10n ** 18n), /price/);
  assert.throws(() => budget(21_000n, 0n, 10n ** 18n), /price/);
  assert.throws(() => budget(10_000_000n, p, 10n ** 18n), /estimate/);
  assert.throws(() => budget(21_000n, p, 10n ** 18n, 10n ** 16n), /limits/);
});
