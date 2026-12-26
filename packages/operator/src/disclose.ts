import assert from "node:assert/strict";
import { encodeFunctionData, isAddressEqual, parseAbi, parseEventLogs } from "viem";
import { formatUnits6 } from "@window-two/ledger";
import { readDisclosure, WRAPPER } from "@window-two/receipt";
import { requireToken } from "@window-two/settlement/token";
import type { Participants } from "./accounts.ts";
import { books } from "./accounts.ts";
import { execute, recorded } from "./journal.ts";
import { reconcile } from "./reconcile.ts";
import { inspectPayment } from "./run.ts";

const abi = parseAbi([
  "function requestDiscloseEncryptedAmount(bytes32 encryptedAmount)",
  "function discloseEncryptedAmount(bytes32 encryptedAmount, uint64 cleartextAmount, bytes decryptionProof)",
  "event AmountDiscloseRequested(bytes32 indexed encryptedAmount, address indexed requester)",
]);

/**
 * Irreversible. Only handles from these two disposable suppliers' completed
 * test invoices are eligible. No arbitrary address, hash or handle argument.
 */
export async function discloseTestReceipt(
  people: Participants,
  book: "main" | "control",
  consent: boolean,
) {
  if (!consent) throw Error("Publishing a test receipt requires explicit consent.");
  const { client } = people;
  const { supplier } = books[book];
  const recipient = people.sender(supplier);
  const key = (step: string) => `${book}-${step}`;
  const payment = recorded(key("payment"));
  if (!payment || !recorded(key("repeat-claim")) || !recorded(key("combined-3")))
    throw Error("Finish and check the synthetic order before publishing the test receipt.");
  const { data, figures } = await reconcile(people, book);
  assert.equal(data.phase, "Settled");
  assert.equal(data.count, 2n);
  assert.equal(figures.credit, 0n);
  assert.ok(isAddressEqual(payment.from, data.order.holders[0]));
  assert.ok(payment.to && isAddressEqual(payment.to, WRAPPER));
  await requireToken(client, [recipient.from, payment.from]);
  const receipt = await inspectPayment(people, book, payment.hash);
  assert.ok(isAddressEqual(receipt.to, recipient.from));
  console.log(
    `Publishing this synthetic supplier receipt permanently: ${receipt.hash} log ${receipt.logIndex}`,
  );

  // A fixed reserve for two small calls at most. No transfers to third parties.
  const gas = key("supplier-gas");
  const topUp = 150_000_000_000_000n;
  if (recorded(gas) || (await client.getBalance({ address: recipient.from })) < topUp)
    await execute(gas, people.sender("issuer"), async () => ({ to: recipient.from, data: "0x" }), {
      broadcast: true,
      gasRecipient: recipient.from,
      topUp,
    });
  const request = await execute(
    key("publish-request"),
    recipient,
    async () => ({
      to: WRAPPER,
      data: encodeFunctionData({
        abi,
        functionName: "requestDiscloseEncryptedAmount",
        args: [receipt.handle],
      }),
    }),
    { broadcast: true },
  );
  const requests = parseEventLogs({
    abi,
    logs: request.logs,
    eventName: "AmountDiscloseRequested",
  }).filter((event) => isAddressEqual(event.address, WRAPPER));
  assert.equal(requests.length, 1);
  assert.equal(requests[0].args.encryptedAmount, receipt.handle);
  assert.ok(isAddressEqual(requests[0].args.requester, recipient.from));
  const published = await execute(
    key("publish-proof"),
    recipient,
    async () => {
      const session = await people.session(supplier);
      const { value, proof } = await session.public64(receipt.handle);
      assert.equal(value, receipt.amount);
      return {
        to: WRAPPER,
        data: encodeFunctionData({
          abi,
          functionName: "discloseEncryptedAmount",
          args: [receipt.handle, value, proof],
        }),
      };
    },
    { broadcast: true },
  );
  const amount = await readDisclosure(client, receipt, published.transactionHash);
  assert.equal(amount, receipt.amount);
  console.log(
    `  public synthetic receipt · ${formatUnits6(amount)} cUSDCMock · ${published.transactionHash}`,
  );
}
