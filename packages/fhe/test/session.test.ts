import assert from "node:assert/strict";
import test from "node:test";
import {
  createPublicClient,
  createWalletClient,
  custom,
  zeroAddress,
  zeroHash,
  type Address,
  type Hex,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet, sepolia } from "viem/chains";
import { NotEntitledError } from "@zama-fhe/sdk";
import { isAccessDenial } from "../src/browser.ts";
import { createSession } from "../src/node.ts";

const contract = "0xbD875FBC6048461f703691793049Da082CeF9e78";

test("an access denial must identify this exact reader, contract and handle", async () => {
  const expected = {
    account: privateKeyToAccount(generatePrivateKey()).address,
    contractAddress: contract,
    encryptedValue: zeroHash,
  } as const;
  const denied = new NotEntitledError(expected);
  assert.ok(await isAccessDenial(denied, expected));
  for (const other of [
    { account: zeroAddress },
    { contractAddress: zeroAddress },
    { encryptedValue: "0x01" },
  ])
    assert.equal(
      await isAccessDenial(new NotEntitledError({ ...expected, ...other }), expected),
      false,
    );
  for (const error of [new Error(denied.message), new Error("Timeout"), { ...denied }, undefined])
    assert.equal(await isAccessDenial(error, expected), false);
});

// Offline tests allow only client identity reads. No SDK operations are simulated.
function fixture() {
  const account = privateKeyToAccount(generatePrivateKey());
  const state = { accounts: [account.address] as Address[], chainId: "0x61" };
  const transport = custom(
    {
      async request({ method }) {
        if (method === "eth_accounts") return state.accounts;
        if (method === "eth_chainId") return state.chainId;
        throw new Error(`Unexpected request: ${method}`);
      },
    },
    { retryCount: 0 },
  );
  const options = { transport, chain: bscTestnet };
  return {
    state,
    publicClient: createPublicClient(options),
    local: createWalletClient({ ...options, account }),
    injected: createWalletClient({ ...options, account: account.address }),
    disconnected: createWalletClient(options),
    wrongChain: createWalletClient({ transport, chain: sepolia, account }),
  };
}

test("requires a connected signer and checks configured and live chains", async () => {
  const { state, publicClient, local, disconnected, wrongChain } = fixture();
  await assert.rejects(createSession(publicClient, disconnected), /Connect a wallet/);
  await assert.rejects(createSession(publicClient, wrongChain), /BSC testnet/);
  state.chainId = "0x1";
  await assert.rejects(createSession(publicClient, local), /network changed/);
});

test("injected wallet switch invalidates the session even after switching back", async () => {
  const { state, publicClient, injected } = fixture();
  const session = await createSession(publicClient, injected);
  assert.deepEqual(await session.decrypt(contract, []), []);
  state.accounts = [privateKeyToAccount(generatePrivateKey()).address];
  await assert.rejects(session.decrypt(contract, []), /Wallet or network changed/);
  state.accounts = [injected.account.address];
  await assert.rejects(session.decrypt(contract, []), { name: "AbortError" });
});

test("rejects invalid amounts, absent contracts and malformed or uninitialized handles", async () => {
  const { publicClient, local } = fixture();
  const session = await createSession(publicClient, local);
  try {
    for (const value of [-1n, 1n << 64n]) {
      await assert.rejects(session.encrypt64(contract, value), RangeError);
    }
    await assert.rejects(session.encrypt64(zeroAddress, 0n), /contract address/);
    await assert.rejects(session.decrypt(contract, [zeroHash]), /euint64/);
    await assert.rejects(session.public64("0xab"), /euint64/);
    for (const suffix of ["00000000000000010500", "00000000000000610400", "00000000000000610501"]) {
      const invalid: Hex = `0x${"00".repeat(22)}${suffix}`;
      await assert.rejects(session.public64(invalid), /euint64/);
    }
  } finally {
    session.destroy();
  }
});

test("destroy cancels pending work and blocks reuse at both uint64 bounds", async () => {
  const { publicClient, local } = fixture();
  const session = await createSession(publicClient, local);
  const pending = session.encrypt64(contract, 0n);
  session.destroy();
  session.destroy();
  await assert.rejects(pending, { name: "AbortError" });
  await assert.rejects(session.encrypt64(contract, (1n << 64n) - 1n), { name: "AbortError" });
});
