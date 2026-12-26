import { isAddressEqual, zeroHash, type Address, type PublicClient } from "viem";
import { abi } from "./generated/abi.ts";
import { identify } from "./identity.ts";
import { assertChain } from "./network.ts";
import { installments, type Installment, type Snapshot } from "./order.ts";
import type { Decryptor } from "./token.ts";

const stale = "The installment page changed or is incomplete. Refresh the order.";

/** Check one displayed page, including payments still awaiting allocation. */
export async function verifyMints(
  client: PublicClient,
  session: Decryptor,
  account: Address,
  data: Snapshot,
  rows: readonly Installment[],
  end = data.count,
) {
  const { blockNumber, timestamp } = data;
  if (!isAddressEqual(account, data.order.registrar))
    throw Error("Only the registrar can check these mints.");
  const order = await identify(client, data.order.hash);
  if (
    !isAddressEqual(order.controller, data.order.controller) ||
    !isAddressEqual(order.registrar, account) ||
    order.block !== data.order.block ||
    blockNumber < order.block ||
    end <= 0n ||
    end > data.count
  )
    throw Error(stale);

  const { controller } = order;
  const [block, count, fills] = await Promise.all([
    client.getBlock({ blockNumber }),
    client.readContract({ abi, address: controller, functionName: "fillCount", blockNumber }),
    installments(client, { ...data, order }, end),
  ]);
  if (
    block.number !== blockNumber ||
    block.timestamp !== timestamp ||
    !block.hash ||
    block.hash === zeroHash ||
    count !== data.count ||
    fills.length !== rows.length
  )
    throw Error(stale);
  const handles = Array.from(fills, (fill, i) => {
    const row = rows[i];
    if (
      !fill ||
      !row ||
      fill.index !== row.index ||
      fill.before !== row.before ||
      fill.sold !== row.sold ||
      fill.cash !== row.cash ||
      fill.fundedAt !== row.fundedAt ||
      fill.sharesAt !== row.sharesAt ||
      fill.cashAt !== row.cashAt ||
      fill.wrapped !== row.wrapped ||
      typeof fill.before !== "bigint" ||
      typeof fill.sold !== "bigint" ||
      fill.sold <= 0n ||
      fill.sold > fill.before ||
      typeof fill.sharesAt !== "bigint" ||
      typeof fill.cashAt !== "bigint" ||
      typeof fill.cash !== "bigint" ||
      fill.cash <= 0n ||
      fill.cash > data.cash ||
      typeof fill.fundedAt !== "bigint" ||
      fill.fundedAt < order.created ||
      fill.fundedAt > timestamp ||
      !/^0x[\da-f]{44}00000000000000610500$/i.test(fill.wrapped)
    )
      throw Error(stale);
    return fill.wrapped;
  });

  // WindowTwo._wrap persists ACL permission for this controller and the registrar.
  const amounts = await session.decrypt(controller, handles);
  if (amounts.length !== fills.length) throw Error("Incomplete mint amounts. Retry the read.");
  await assertChain(client);
  if ((await client.getBlock({ blockNumber })).hash !== block.hash) throw Error(stale);
  return fills.map(({ index, cash }, i) => {
    const minted = amounts[i];
    if (typeof minted !== "bigint" || minted < 0n || minted >= 1n << 64n)
      throw Error("Invalid mint amount. Retry the read.");
    return { index, minted, matches: minted === cash };
  });
}
