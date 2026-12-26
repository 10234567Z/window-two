import assert from "node:assert/strict";
import {
  decodeFunctionData,
  encodeFunctionData,
  formatEther,
  zeroHash,
  type Address,
  type Hex,
} from "viem";
import { allocateSequence, checkPolicy, formatUnits6 } from "@window-two/ledger";
import { BILL, FILLS, ORDERS } from "@window-two/ledger/examples";
import { openReceipt, readReceipt, WRAPPER } from "@window-two/receipt";
import { abi, snapshot, type Order } from "@window-two/settlement";
import {
  balance,
  balanceHandle,
  funding,
  requireToken,
  tokenAbi,
} from "@window-two/settlement/token";
import {
  newOrder,
  orderCall,
  payment,
  type Action,
  type Call,
} from "@window-two/settlement/transactions";
import { books, type Book, type Participants, type Role } from "./accounts.ts";
import { budget, execute, recorded } from "./journal.ts";
import { checkAccess, readOrder, reconcile } from "./reconcile.ts";

export const stages = [
  "create",
  "seal",
  "dispatch",
  "friday",
  "claim",
  "pay",
  "monday",
  "close",
] as const;
export type Stage = (typeof stages)[number];
export type Options = { book: Book; through: Stage; broadcast: boolean; negativeTest: boolean };

/** The web payment path always refuses insufficient funds. This exception is
 * tightly scoped to a disposable control payer, invoice and recipient. */
async function negativePayment(people: Participants, enabled: boolean): Promise<Call> {
  if (!enabled) throw Error("The control transfer requires explicit negative-test consent.");
  const sender = people.sender("a2");
  const session = await people.session("a2");
  const recipient = people.address("supplier2");
  const current = await balance(people.client, session, sender.from);
  assert.ok(current.initialized && current.amount === BILL - 1n);
  await assert.rejects(
    payment(sender, session, recipient, BILL),
    /Insufficient funds at six decimals/,
  );
  console.log(
    "Control only: normal payment blocked. Testing the wrapper with a one-atom shortfall.",
  );
  const { handle, proof } = await session.encrypt64(WRAPPER, BILL);
  assert.equal(await balanceHandle(people.client, sender.from), current.handle);
  return {
    to: WRAPPER,
    data: encodeFunctionData({
      abi: tokenAbi,
      functionName: "confidentialTransfer",
      args: [recipient, handle, proof],
    }),
  };
}

export async function inspectPayment(people: Participants, book: "control" | "main", hash: Hex) {
  const { holders, supplier } = books[book];
  const from = people.address(holders[0]);
  const to = people.address(supplier);
  const receipt = await openReceipt(
    people.client,
    { from, to, hash },
    to,
    await people.session(supplier),
    BILL,
  );
  const actual = book === "main" ? BILL : 0n;
  assert.equal(receipt.amount, actual);
  assert.equal(receipt.outcome, book === "main" ? "ship" : "hold");
  const recipient = await balance(people.client, await people.session(supplier), to);
  assert.equal(recipient.amount, actual);
  console.log(
    `  supplier opened ${receipt.handle} · ${formatUnits6(receipt.amount)} cUSDCMock · ${receipt.outcome}`,
  );
  return receipt;
}

export async function run(people: Participants, options: Options) {
  const { book, through, broadcast, negativeTest } = options;
  const { client } = people;
  const { holders } = books[book];
  const issuer = people.sender("issuer");
  const members = people.roster(book);
  const inputs = ORDERS[book];
  const key = (name: string) => `${book}-${name}`;
  const known = (name: string) => recorded(key(name));
  const price = await client.getGasPrice();
  const funds = await client.getBalance({ address: issuer.from });
  console.log(`Chain 97 · ${book} through ${through} · registrar ${formatEther(funds)} tBNB`);
  if (broadcast && !known("create") && funds === 0n)
    throw Error(`Fund ${issuer.from} with testnet tBNB first.`);

  async function submit(name: string, role: Role, prepare: () => Promise<Call>) {
    const sender = people.sender(role);
    return execute(
      key(name),
      sender,
      async () => {
        const call = await prepare();
        if (role !== "issuer") {
          const recipient = sender.from;
          const gasName = key(`${name}-gas`);
          const [estimate, held] = await Promise.all([
            client.estimateGas({
              ...call,
              account: recipient,
              stateOverride: [{ address: recipient, balance: 10n ** 18n }],
            }),
            client.getBalance({ address: recipient }),
          ]);
          const target = (budget(estimate, price, 10n ** 18n) + 20_000n) * price;
          if (held < target || recorded(gasName)) {
            await execute(gasName, issuer, async () => ({ to: recipient, data: "0x" }), {
              broadcast,
              gasRecipient: recipient,
              topUp: target - held,
            });
          }
        }
        return call;
      },
      { broadcast },
    );
  }

  await submit("create", "issuer", async () => {
    const participants: Address[] = [...members];
    if (book !== "concentrated") participants.push(people.address(books[book].supplier));
    for (const addr of participants)
      assert.equal(await balanceHandle(client, addr), zeroHash, "Expected a fresh token wallet");
    return newOrder(issuer, members);
  });
  const order = await readOrder(people, book);
  console.log(`  ${order.hash} · ${order.controller}`);
  if (through === "create") return;

  async function act(name: string, action: Action, role: Role = "issuer") {
    return submit(name, role, async () => {
      const data = await snapshot(client, order);
      const call = await orderCall(people.sender(role), data, action, () => people.session(role));
      if (action.kind === "dispatch") {
        const decoded = decodeFunctionData({ abi, data: call.data });
        assert.equal(decoded.functionName, "dispatch");
        const expected = checkPolicy(inputs) ? inputs.reduce<bigint>((n, i) => n + i, 0n) : 0n;
        assert.equal(
          decoded.args[0],
          expected,
          "Public release disagrees with the reference policy",
        );
      }
      return call;
    });
  }

  for (let i = 0; i < 4; i++)
    await act(`reserve-${i + 1}`, { kind: "reserve", amount: inputs[i] }, holders[i]);
  await act("seal", { kind: "seal" });
  if (through === "seal") return;
  await act("dispatch", { kind: "dispatch" });
  if (through === "dispatch" || book === "concentrated") {
    const { data } = await reconcile(people, book);
    await checkAccess(people, book, data);
    return;
  }
  const buyer = holders[0];
  const supplier = books[book].supplier;
  const expected = allocateSequence(inputs, FILLS);

  async function fill(day: "friday" | "monday", which: 0 | 1) {
    const fill = FILLS[which];
    if (
      known(`${day}-mint`) ||
      (!known(`${day}-fund`) &&
        (await funding(client, issuer.from, order.controller)).cash < fill.cash)
    )
      await act(`${day}-mint`, { kind: "mint", ...fill });
    await act(`${day}-approve`, { kind: "approve", ...fill });
    await act(`${day}-fund`, { kind: "fund", ...fill });
    await act(`${day}-shares`, { kind: "allocateShares" });
    await act(`${day}-cash`, { kind: "allocateCash" });
  }

  async function claim(name: string, role: Role, expected: bigint) {
    const tx = await act(name, { kind: "claim" }, role);
    const event = await readReceipt(client, {
      hash: tx.transactionHash,
      from: order.controller,
      to: people.address(role),
    });
    const values = await (await people.session(role)).decrypt(WRAPPER, [event.handle]);
    assert.deepEqual(values, [expected], "The claim token receipt differs from the allocation");
    console.log(`  ${name} · holder opened ${formatUnits6(values[0])} cUSDCMock`);
  }

  await fill("friday", 0);
  if (through === "friday") {
    const { data } = await reconcile(people, book);
    await checkAccess(people, book, data);
    return;
  }
  await claim("friday-claim", buyer, expected[0].credits[0]);
  if (through === "claim") {
    await reconcile(people, book);
    return;
  }
  const tx = await submit("payment", buyer, async () => {
    const state = await snapshot(client, order);
    assert.equal(state.phase, "Pending");
    assert.equal(state.count, 1n);
    const session = await people.session(buyer);
    const cash = await balance(client, session, people.address(buyer));
    assert.equal(cash.amount, expected[0].credits[0]);
    const to = people.address(supplier);
    assert.equal(await balanceHandle(client, to), zeroHash);
    return book === "main"
      ? payment(people.sender(buyer), session, to, BILL)
      : negativePayment(people, negativeTest);
  });
  const receipt = await inspectPayment(people, book, tx.transactionHash);
  if (through === "pay") {
    const { figures } = await reconcile(people, book);
    assert.equal(figures.received, expected[0].credits[0]);
    return;
  }
  await fill("monday", 1);
  if (through === "monday") {
    await reconcile(people, book);
    return;
  }
  await claim("monday-claim", buyer, expected[1].credits[0]);
  await claim("repeat-claim", buyer, 0n);
  for (const i of [1, 2])
    await claim(`combined-${i + 1}`, holders[i], expected[0].credits[i] + expected[1].credits[i]);
  const { data, figures, statements } = await reconcile(people, book);
  assert.equal(figures.credit, 0n);
  let accounted = receipt.amount;
  for (let i = 0; i < 4; i++) {
    const holder = holders[i];
    const token = await balance(client, await people.session(holder), people.address(holder));
    assert.equal(token.amount + (i === 0 ? receipt.amount : 0n), statements[i].received);
    accounted += token.amount;
  }
  assert.equal(accounted, data.cash);
  console.log(`  holder wallets plus supplier wallet: ${formatUnits6(accounted)} cUSDCMock`);
  await checkAccess(people, book, data);
}

export async function status(people: Participants) {
  const { client } = people;
  const address = people.address("issuer");
  const [state, price, amount] = await Promise.all([
    requireToken(client, [address]),
    client.getGasPrice(),
    client.getBalance({ address }),
  ]);
  console.log(`BSC testnet (97) · block ${state.blockNumber} · ${price} wei per gas`);
  console.log(`Registrar ${address} · ${formatEther(amount)} tBNB`);
  console.log(
    `Mint limit ${formatUnits6(state.limit)} USDCMock · ${state.observers.length} wrapper observers`,
  );
  for (const book of Object.keys(books) as Book[]) {
    if (!recorded(`${book}-create`)) continue;
    const order: Order = await readOrder(people, book);
    const data = await snapshot(client, order);
    console.log(`${book} · ${order.hash} · ${data.phase} · ${data.count} fills`);
  }
}
