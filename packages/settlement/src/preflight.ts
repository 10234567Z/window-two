import {
  createWalletClient,
  custom,
  decodeFunctionResult,
  encodeFunctionData,
  getContractAddress,
  isAddressEqual,
  parseEventLogs,
  zeroHash,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { abi } from "./generated/abi.ts";
import { deployment, roster } from "./identity.ts";
import { assertChain } from "./network.ts";

export type Cipher = { handle: Hex; proof: Hex };
export type Reservation = Cipher & { holder: Address };

/** One disposable identity. Sign locally and use the public client's fallbacks for chain checks only. */
export function trialWallet(client: PublicClient) {
  return createWalletClient({
    account: privateKeyToAccount(generatePrivateKey()),
    chain: bscTestnet,
    transport: custom(client, { retryCount: 0, methods: { include: ["eth_chainId"] } }),
  });
}

/**
 * Test a real proof against the current host, without submitting transactions.
 * The node discards every state change. Handles produced here cannot be decrypted.
 */
export async function checkIntake(
  client: PublicClient,
  registrar: Address,
  holders: readonly Address[],
  entries: Reservation[],
) {
  await assertChain(client);
  const members = roster(holders, registrar);
  if (
    entries.length < 1 ||
    entries.length > 4 ||
    entries.some((e, i) => !isAddressEqual(e.holder, members[i]))
  )
    throw Error("Check the holder order.");
  const nonce = await client.getTransactionCount({ address: registrar });
  const controller = getContractAddress({ from: registrar, nonce: BigInt(nonce) });
  const seal = entries.length === 4;
  const read = seal
    ? encodeFunctionData({ abi, functionName: "release" })
    : encodeFunctionData({ abi, functionName: "statement", args: [members[0]] });
  const calls = [
    { to: null, account: registrar, data: deployment(members, registrar), gas: 6_000_000n },
    ...entries.map(({ holder, handle, proof }) => ({
      to: controller,
      account: holder,
      gas: 2_000_000n,
      data: encodeFunctionData({ abi, functionName: "reserve", args: [handle, proof] }),
    })),
    ...(seal
      ? [
          {
            to: controller,
            account: registrar,
            gas: 2_000_000n,
            data: encodeFunctionData({ abi, functionName: "seal" }),
          },
        ]
      : []),
    { to: controller, account: registrar, gas: 150_000n, data: read },
  ];
  const [block] = await client.simulateBlocks({ blocks: [{ calls }] });
  if (!block || block.calls.length !== calls.length) throw Error("Incomplete network simulation.");
  for (const [index, reply] of block.calls.entries()) {
    if (reply.status !== "success")
      throw Error(`Testnet simulation failed at call ${index + 1}.`, { cause: reply.error });
  }
  const accepted = entries.map(({ holder }, i) => {
    const call = block.calls[i + 1];
    const logs = parseEventLogs({
      abi,
      eventName: "Reserved",
      logs: call.logs ?? [],
      strict: true,
    });
    if (
      logs.length !== 1 ||
      !isAddressEqual(logs[0].address, controller) ||
      !isAddressEqual(logs[0].args.holder, holder)
    )
      throw Error("Missing simulated reservation.");
    return call.gasUsed;
  });
  const data = block.calls.at(-1)!.data;
  const result = seal
    ? decodeFunctionResult({ abi, functionName: "release", data })
    : decodeFunctionResult({ abi, functionName: "statement", data })[0];
  if (result === zeroHash || !/^0x[0-9a-f]{44}00000000000000610500$/i.test(result))
    throw Error("The simulated controller did not return an encrypted result.");
  return { controller, accepted, result, sealed: seal };
}
