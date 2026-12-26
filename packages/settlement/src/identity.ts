import { WRAPPER } from "@window-two/receipt";
import {
  decodeAbiParameters,
  encodeDeployData,
  getContractAddress,
  isAddressEqual,
  slice,
  size,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import { abi } from "./generated/abi.ts";
import { bytecode } from "./generated/init.ts";
import { address, assertChain, txId } from "./network.ts";

export type Roster = readonly [Address, Address, Address, Address];
export function roster(values: readonly string[], registrar: Address): Roster {
  if (values.length !== 4) throw Error("Provide all four holders in order.");
  const holders = values.map(address);
  if (new Set([address(registrar), ...holders]).size !== 5)
    throw Error("Each holder and the registrar must have a different address.");
  return [holders[0], holders[1], holders[2], holders[3]];
}

export function deployment(holders: Roster, registrar: Address): Hex {
  return encodeDeployData({
    abi,
    bytecode,
    args: [roster(holders, registrar), address(registrar), WRAPPER],
  });
}

// A look-alike contract with the same public getters must never receive an approval.
export function parseDeployment(input: Hex, sender: Address) {
  const wrong = "This transaction did not create a matching Window Two order.";
  if (size(input) !== size(bytecode) + 192 || !input.toLowerCase().startsWith(bytecode))
    throw Error(wrong);
  const [members, registrar, wrapper] = decodeAbiParameters(
    [{ type: "address[4]" }, { type: "address" }, { type: "address" }],
    slice(input, size(bytecode)),
  );
  const holders = roster(members, registrar);
  if (
    !isAddressEqual(registrar, sender) ||
    !isAddressEqual(wrapper, WRAPPER) ||
    input.toLowerCase() !== deployment(holders, registrar).toLowerCase()
  )
    throw Error(wrong);
  return { holders, registrar };
}

export async function identify(client: PublicClient, id: string) {
  const hash = txId(id);
  await assertChain(client);
  const [tx, receipt, height] = await Promise.all([
    client.getTransaction({ hash }),
    client.getTransactionReceipt({ hash }),
    client.getBlockNumber({ cacheTime: 0 }),
  ]);
  if (
    tx.to != null ||
    tx.value !== 0n ||
    tx.hash !== hash ||
    receipt.transactionHash !== hash ||
    receipt.status !== "success" ||
    !receipt.contractAddress ||
    tx.blockHash !== receipt.blockHash ||
    tx.blockNumber !== receipt.blockNumber ||
    tx.transactionIndex !== receipt.transactionIndex ||
    !isAddressEqual(receipt.from, tx.from)
  )
    throw Error("Use the transaction hash that created the order.");
  if (height <= receipt.blockNumber) throw Error("Waiting for two confirmations.");
  const block = await client.getBlock({ blockNumber: receipt.blockNumber });
  const controller = getContractAddress({ from: tx.from, nonce: BigInt(tx.nonce) });
  if (
    block.hash !== receipt.blockHash ||
    block.transactions[receipt.transactionIndex] !== hash ||
    !isAddressEqual(receipt.contractAddress, controller)
  )
    throw Error("Recheck the order’s creation block.");
  return {
    hash,
    controller,
    ...parseDeployment(tx.input, tx.from),
    block: block.number,
    created: block.timestamp,
  };
}

export type Order = Awaited<ReturnType<typeof identify>>;
