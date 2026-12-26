import assert from "node:assert/strict";
import test from "node:test";
import {
  createPublicClient,
  custom,
  encodeEventTopics,
  parseAbi,
  toHex,
  zeroAddress,
  zeroHash,
  type Hex,
  type PublicClient,
} from "viem";
import { bscTestnet } from "viem/chains";
import {
  openReceipt,
  readDisclosure,
  readReceipt,
  WRAPPER,
  type TransferRef,
} from "../src/index.ts";

const abi = parseAbi([
  "event ConfidentialTransfer(address indexed from, address indexed to, bytes32 indexed amount)",
  "event AmountDisclosed(bytes32 indexed encryptedAmount, uint64 amount)",
]);
const ref: TransferRef = {
  hash: `0x${"ab".repeat(32)}`,
  from: `0x${"11".repeat(20)}`,
  to: `0x${"22".repeat(20)}`,
};
const stranger = `0x${"33".repeat(20)}` as const;
const handle: Hex = `0x${"ad".repeat(22)}00000000000000610500`;
const blockHash = toHex(42, { size: 32 });
const disclosureHash = toHex(43, { size: 32 });
const max = (1n << 64n) - 1n;
const session = (...values: bigint[]) => ({ decrypt: async () => values });

// Real viem formatters over a read-only in-memory JSON-RPC transport.
function fixture() {
  const log = {
    address: "0xbd875fbc6048461f703691793049da082cef9e78",
    blockHash,
    blockNumber: "0xa",
    transactionHash: ref.hash,
    transactionIndex: "0x0",
    removed: false,
    logIndex: "0x2",
    data: "0x",
    topics: [
      ...encodeEventTopics({
        abi,
        eventName: "ConfidentialTransfer",
        args: { from: ref.from, to: ref.to, amount: handle },
      }),
    ] as Hex[],
  };
  const proof = {
    ...log,
    transactionHash: disclosureHash,
    transactionIndex: "0x1",
    logIndex: "0x3",
    topics: [
      ...encodeEventTopics({
        abi,
        eventName: "AmountDisclosed",
        args: { encryptedAmount: handle },
      }),
    ] as Hex[],
    data: toHex(max, { size: 32 }),
  };
  function mined(entry: typeof log) {
    const { blockHash, blockNumber, transactionHash, transactionIndex } = entry;
    return {
      blockHash,
      blockNumber,
      transactionHash,
      transactionIndex,
      logs: [entry],
      status: "0x1",
    };
  }
  const state = {
    chain: "0x61",
    head: "0xb",
    pending: false,
    block: { hash: blockHash, number: "0xa", transactions: [ref.hash, disclosureHash] },
    receipt: mined(log),
    disclosure: mined(proof),
    log,
    proof,
  };
  const client: PublicClient = createPublicClient({
    chain: bscTestnet,
    cacheTime: 0,
    transport: custom(
      {
        async request({ method, params }) {
          switch (method) {
            case "eth_chainId":
              return state.chain;
            case "eth_blockNumber":
              return state.head;
            case "eth_getBlockByNumber": {
              assert.deepEqual(params, ["0xa", false]);
              return state.block;
            }
            case "eth_getTransactionReceipt":
              if (state.pending) return null;
              if (params[0] === ref.hash) return state.receipt;
              if (params[0] === disclosureHash) return state.disclosure;
              throw new Error("Unexpected transaction");
            default:
              throw new Error(`Unexpected RPC ${method}`);
          }
        },
      },
      { retryCount: 0 },
    ),
  });
  return { client, state };
}

test("canonical token receipt at exactly two confirmations has no clear amount", async () => {
  const { client, state } = fixture();
  state.receipt.logs.unshift({ ...state.log, address: stranger, logIndex: "0x1" });
  const result = await readReceipt(client, { ...ref, hash: `0x${"AB".repeat(32)}` });
  assert.deepEqual(result, {
    ...ref,
    handle,
    logIndex: 2,
    block: 10n,
    blockHash,
    key: `${WRAPPER.toLowerCase()}:97:${ref.hash}:2`,
  });
});

test("invalid references and other parties cannot claim this transfer", async () => {
  const { client } = fixture();
  const invalid: Partial<TransferRef>[] = [
    { hash: "0x12" },
    { hash: zeroHash },
    { from: zeroAddress },
    { to: zeroAddress },
    { from: "0x1" },
    { to: ref.from },
    { from: stranger },
    { to: stranger },
    { from: ref.to, to: ref.from },
  ];
  for (const change of invalid) await assert.rejects(readReceipt(client, { ...ref, ...change }));
});

type State = ReturnType<typeof fixture>["state"];
const failures: Record<string, (s: State) => void> = {
  "wrong chain": (s) => (s.chain = "0x38"),
  pending: (s) => (s.pending = true),
  revert: (s) => (s.receipt.status = "0x0"),
  unmined: (s) => (s.receipt.blockNumber = ""),
  "one confirmation": (s) => (s.head = "0xa"),
  "wrong receipt": (s) => (s.receipt.transactionHash = disclosureHash),
  "wrong block height": (s) => (s.block.number = "0x9"),
  "orphaned block": (s) => (s.block.hash = disclosureHash),
  "wrong transaction at position": (s) => s.block.transactions.reverse(),
  "missing transfer": (s) => (s.receipt.logs = []),
  duplicate: (s) => s.receipt.logs.push({ ...s.log }),
  "ambiguous transfer": (s) => s.receipt.logs.push({ ...s.log, logIndex: "0x4" }),
  "duplicate index": (s) => s.receipt.logs.push({ ...s.log, address: stranger }),
  "wrong proxy": (s) => (s.log.address = stranger),
  "removed log": (s) => (s.log.removed = true),
  "negative index": (s) => (s.log.logIndex = "-1"),
  "missing index": (s) => (s.log.logIndex = ""),
  "wrong log transaction": (s) => (s.log.transactionHash = disclosureHash),
  "wrong log position": (s) => (s.log.transactionIndex = "0x1"),
  "wrong log block": (s) => (s.log.blockHash = disclosureHash),
  "wrong log height": (s) => (s.log.blockNumber = "0x9"),
  "wrong signature": (s) => (s.log.topics[0] = zeroHash),
  "noncanonical address padding": (s) => (s.log.topics[1] = `0xff${s.log.topics[1].slice(4)}`),
  "extra data": (s) => (s.log.data = "0x00"),
  "extra topic": (s) => s.log.topics.push(zeroHash),
  "missing handle": (s) => s.log.topics.pop(),
  "zero handle": (s) => (s.log.topics[3] = zeroHash),
  "truncated handle": (s) => (s.log.topics[3] = "0x01"),
  "wrong handle chain": (s) => (s.log.topics[3] = `0x${handle.slice(2, -6)}380500`),
  "wrong handle type": (s) => (s.log.topics[3] = `0x${handle.slice(2, -4)}0400`),
  "wrong handle version": (s) => (s.log.topics[3] = `0x${handle.slice(2, -2)}01`),
};
for (const [name, change] of Object.entries(failures)) {
  test(`reject before decrypt: ${name}`, async () => {
    const { client, state } = fixture();
    change(state);
    let calls = 0;
    await assert.rejects(
      openReceipt(
        client,
        ref,
        ref.to,
        {
          async decrypt() {
            calls++;
            return [1n];
          },
        },
        1n,
      ),
    );
    assert.equal(calls, 0);
  });
}

test("exact atomic comparison for both endpoints, including zero and overpayment", async () => {
  const { client } = fixture();
  for (const reader of [ref.to, ref.from]) {
    for (const [value, expected] of [
      [0n, 1n],
      [2n, 1n],
      [max - 1n, max],
      [max, max],
    ]) {
      const opened = await openReceipt(
        client,
        ref,
        reader,
        {
          async decrypt(contract, handles) {
            assert.equal(contract, WRAPPER);
            assert.deepEqual(handles, [handle]);
            return [value];
          },
        },
        expected,
      );
      assert.equal(opened.amount, value);
      assert.equal(opened.outcome, value === expected ? "ship" : "hold");
    }
  }
});

test("reader and expected amount validated before private read", async () => {
  const { client } = fixture();
  let calls = 0;
  const spy = {
    async decrypt() {
      calls++;
      return [1n];
    },
  };
  await assert.rejects(openReceipt(client, ref, stranger, spy, 1n), /endpoint/);
  for (const expected of [0n, -1n, max + 1n, 1 as unknown as bigint]) {
    await assert.rejects(openReceipt(client, ref, ref.to, spy, expected), /positive/);
  }
  assert.equal(calls, 0);
});

test("absent, ambiguous, malformed or denied reads never yield an outcome", async () => {
  const { client } = fixture();
  for (const values of [[], [1n, 1n], [-1n], [max + 1n], [1 as unknown as bigint]]) {
    await assert.rejects(
      openReceipt(client, ref, ref.to, session(...values), 1n),
      /private amount/,
    );
  }
  await assert.rejects(
    openReceipt(
      client,
      ref,
      ref.to,
      {
        async decrypt() {
          throw new Error("read pending");
        },
      },
      1n,
    ),
    /read pending/,
  );
});

test("delayed private read waits and rejects a reorg before returning a decision", async () => {
  const { client, state } = fixture();
  let release!: (values: bigint[]) => void;
  const delayed = new Promise<bigint[]>((resolve) => (release = resolve));
  let started = false;
  let settled = false;
  const result = openReceipt(
    client,
    ref,
    ref.to,
    {
      decrypt() {
        started = true;
        return delayed;
      },
    },
    1n,
  ).finally(() => (settled = true));
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(started, true);
  assert.equal(settled, false);
  state.block.hash = disclosureHash;
  release([1n]);
  await assert.rejects(result, /canonical/);
});

test("independent public evidence: same-block later event, exact uint64 and zero", async () => {
  const { client, state } = fixture();
  const receipt = await readReceipt(client, ref);
  assert.equal(await readDisclosure(client, receipt, disclosureHash), max);
  state.proof.data = zeroHash;
  assert.equal(await readDisclosure(client, receipt, disclosureHash), 0n);
  await assert.rejects(
    readDisclosure(client, { ...receipt, key: "forged" }, disclosureHash),
    /changed/,
  );
});

const badProofs: Record<string, (s: State) => void> = {
  "wrong token": (s) => (s.proof.address = stranger),
  "other handle": (s) => (s.proof.topics[1] = zeroHash),
  "duplicate disclosure": (s) => s.disclosure.logs.push({ ...s.proof, logIndex: "0x4" }),
  "earlier log": (s) => (s.proof.logIndex = "0x1"),
  "same log": (s) => (s.proof.logIndex = "0x2"),
  overflow: (s) => (s.proof.data = toHex(max + 1n, { size: 32 })),
  "short data": (s) => (s.proof.data = "0x00"),
  "extra topic": (s) => s.proof.topics.push(zeroHash),
  "reverted disclosure": (s) => (s.disclosure.status = "0x0"),
  "lost original": (s) => (s.receipt.logs = []),
};
for (const [name, change] of Object.entries(badProofs)) {
  test(`reject public evidence: ${name}`, async () => {
    const { client, state } = fixture();
    const receipt = await readReceipt(client, ref);
    change(state);
    await assert.rejects(readDisclosure(client, receipt, disclosureHash));
  });
}
