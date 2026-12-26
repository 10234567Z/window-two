# Operating a Window Two test order

Use BNB Smart Chain Testnet (chain `97`, wallet ID `0x61`) and test accounts only. The registrar funds a mock redemption in USDCMock. Holders claim cUSDCMock and may pay a supplier separately. The supplier can check that transfer without opening the order.

## Prepare

From the repository root with Node.js 24.14.0 or later:

```sh
npm ci
npm run dev
```

Open the local address printed by the web server. The development script compiles the contracts first. Use a browser with an injected wallet; accept a network switch or addition only after checking chain 97. Keep signing credentials in the wallet.

- Arrange one registrar and four distinct holder addresses. For a payment exercise, use a separate supplier wallet. Give each transaction sender test tBNB for gas. A supplier verifying a receipt only needs to sign a private read when prompted.
- Agree on holder order, registrar identity, installment terms and a channel for sharing hashes. Check ownership independently. The registrar can read all four statements. The roster is public, and later slots can receive rounding remainders.
- Use unsigned decimal amounts with up to six fractional digits. The [protocol](protocol.md) lists token addresses, limits, privacy risks and accounting checks. Treat a token configuration, observer, pause, restriction or capacity warning as a reason to stop and investigate.

### Check a read request

The app asks for a one-day `UserDecryptRequestVerification` signature on chain 97. Check every entry in `contractAddresses`. The SDK can include contracts already opened during the session: reading a claim receipt after a private statement can list both the order controller and [cUSDCMock](https://testnet.bscscan.com/address/0xbD875FBC6048461f703691793049Da082CeF9e78). This signature authorizes reads of permitted amounts through the session key. Spending requires a separate transaction. Disconnecting clears the local session; it does not revoke on-chain grants or invalidate a previously issued signature.

**Optional proof check:** In **Privacy → Test encryption**, choose **One instruction** or **Four holders**, enter test amounts and select **Encrypt & check**. The [simulation](../packages/settlement/src/preflight.ts) uses temporary identities, encrypted inputs and a testnet RPC. Four holders also exercise sealing. The node discards changes. A returned handle confirms simulated processing; it cannot be opened to determine admission or used as an order ID.

## 1. Registrar: create and invite

1. Connect the registrar wallet. In **Orders → Create an order**, enter holders 1–4 in the agreed order. Choose **Review addresses**, compare every full address and check the registrar. A roster error requires a new deployment.
2. Select **Deploy order**, review the wallet request and confirm. After two confirmations, save **Copy ID** and **Copy order link**. Share the link with each holder. The order ID is the **creation transaction hash**, distinct from the controller address.
3. Open the order. Check **Order details**, the four slots under **Instructions** and the UTC dispatch deadline. Allow enough time for four reservations, sealing, public decryption and dispatch within 24 hours of deployment.

The [order check](../packages/settlement/src/identity.ts) verifies a direct creation transaction, creation code and constructor arguments, registrar as sender, derived controller address and canonical receipt. The [snapshot](../packages/settlement/src/order.ts) checks registrar, token pair, deadline and fund address. Independently confirm the intended registrar and roster: another valid deployment could also pass these checks.

## 2. Each holder: reserve once

1. Open the invitation or paste the creation hash into **Orders → Open an order → Check order**. Verify the roster and registrar before connecting. Confirm the displayed **Holder** number.
2. Enter `0` through `800000` shares. A holder sitting out must still submit `0`. Choose **Review instruction**, inspect the exact reservation and free shares, then **Encrypt & reserve**. Check the account and controller before signing. A mined reservation cannot be edited or withdrawn individually.
3. Refresh and confirm **Submitted** beside your slot. Choose **Decrypt statement** and authorize the private read if prompted. Check that reserved equals remaining, free equals `800,000 − reserved`, and credit and receipts are zero. Disconnect before changing operators.

Anyone can select a submitted slot under **Who has access? → Check permissions**. At the displayed block, the app reads the [Zama access list](../packages/settlement/src/access.ts) for that reservation handle. Check direct persistent grants for the controller, holder and registrar, the other three holders and, if connected, your own wallet. After sealing, compare the public flag for the reservation with the flag for the separate admission result. The check opens no amount. It does not enumerate every address, test delegated rights or establish that a signer successfully decrypted a value.

## 3. Any wallet: seal and dispatch

At **4 / 4**, refresh and select **Seal order**. Sealing permanently permits public decryption of the qualifying total or zero. Once sealed, choose **Submit result**. This obtains the signed public result and submits a separate dispatch transaction.

- **Waiting for fund:** verify order shares and pending shares agree. The fund request is irreversible. Funding can continue past the dispatch deadline.
- **Order closed:** a zero result restores free shares. Check remaining is zero and the original reservation is still recorded.
- **Dispatch deadline passed:** if still in intake or sealed, choose **Return reservations**. Expiry is manual. A previously sealed result remains publicly decryptable.

## 4. Registrar: fund each installment

1. In **Waiting for fund**, enter **Shares sold** and **Cash · USDCMock**. Enter gross cash for this installment, not a unit price. Both amounts must be positive. Sell at most the pending balance. Lifetime cash cannot exceed `1,000,000.000000`; leave at least `0.000001` of capacity if shares will remain.
2. Choose **Review payment**. Check sold shares, remainder, cash, wallet balance and allowance. If offered, **Mint test cash** requests the shortfall from USDCMock. If the shortfall exceeds `maxMintAmount`, stop and arrange sufficient test cash before continuing.
3. If prompted, choose **Approve exact amount**. Verify the asset is USDCMock and the spender is the verified controller. After confirmation, check the allowance equals this installment. Approval alone leaves the order pending.
4. Choose **Fund installment** and sign separately. Confirm the installment number, cash and reduced pending shares. In **Payment funded**, holder shares still reflect the previous allocation. Avoid funding again while an allocation is outstanding.
5. Any connected wallet can now select **Allocate shares**, wait for confirmation, then **Allocate cash**. Repeat the funding cycle only when the order returns to **Waiting for fund**. **All shares settled** ends funding.

Use **Reconcile holder** and **Decrypt statement** for each submitted slot. Verify each installment’s sold shares and credited cash sum to its public amounts. The board reads a block snapshot; compare the displayed block numbers and repeat reads if another transaction intervenes.

Under **Installments**, anyone can choose **Verify backing** on a payment. The app locates its `Funded` event and [checks the receipt](../packages/settlement/src/backing.ts). It matches the three USDCMock transfers, the confidential mint to the controller, the wrap event and the installment’s recorded handle. It checks the wrapper implementation at the end of that block. A pruned node or limited log search can interrupt verification. Retry, or enter the transaction hash for **Fund installment** if the search failed. The RPC supplies block and receipt data.

As registrar, choose **Verify mints**. This opens the controller’s `fills(i).wrapped` handles for the visible page and compares each exact minted amount with the USDCMock that funded it. Review **Older** pages separately for more than eight installments. A mismatch or failed read calls for investigation before further funding. The check neither pauses the contract nor proves the wrapper’s solvency.

## 5. Holder: claim and pay

1. Refresh and **Decrypt statement**. Use **Show exact amount** under **Available now**. Check **Private allocations**; a pending field awaits its allocation transaction. Earlier credit stays claimable during later installments.
2. Select **Claim all available** for positive credit. The contract requests all available credit at execution, so a new allocation can change the amount since review. After confirmation reopen the statement. Check the latest token receipt, **Received to date** and any unpaid credit. A zero transfer leaves credit outstanding.
3. In **Payments → Send payment**, choose **Open balance** and **Show exact amount**. This is wallet cash across sources. Unclaimed credit is unavailable here. Confirm the supplier wallet and invoice independently, enter the exact amount and choose **Review payment**.
4. Verify the destination and amount, then **Encrypt & pay**. The [transaction builder](../packages/settlement/src/transactions.ts) checks the full balance and rechecks its handle before submission. A later balance change can still cause a zero transfer.
5. Save the payment hash. After two confirmations select **Verify transfer**. Check the actual amount, then **Copy receipt link** for the supplier. The link carries the public payment hash. Never substitute an order ID, approval or claim hash for this payment.

If you closed the form, reconnect the original payer and choose **Payments → Send payment → Verify an existing payment**. Enter the original payment hash, supplier and exact invoice amount. After recovering a pending transaction, the hash may already be present. **Verify transfer** only reads the existing transaction.

**Boundary exercise:** Use separate orders and the [reproducible ledger fixtures](protocol.md#reproducible-ledger-fixtures). Keep holder 1’s starting cUSDCMock balance at zero for each case. Pause after allocating fill 1 and claim it before fill 2. Both previews show `10,000.00`. Main makes `10,000.000000` available; control makes `9,999.999999` available. Reviewing a `10,000.000000` payment in control should report a one-atom shortfall and produce no payment hash. The fixture calculations can be checked offline without deploying either order.

## 6. Supplier: verify before release

1. Open the receipt link or use **Payments → Check receipt**, paste the payment transaction hash and select **Continue**. Connect the exact receiving wallet.
2. From your own unpaid invoice, enter **Expected payer** and **Exact amount due · cUSDCMock**. Choose **Verify & open receipt**. Check the read request against the wrapper. No transfer or approval is required.
3. Check sender, recipient, transaction hash, log index and all six decimals. **Hold shipment** for zero, underpayment or overpayment. Also hold on missing or ambiguous logs, a pending read, a network error or any prior use.
4. For **Payment matched**, check your shared records. Record the receipt key `lowercase-wrapper:97:lowercase-transaction-hash:log-index` against exactly one unpaid invoice, enforcing uniqueness across operators. Then tick the invoice confirmation and choose **Mark shipment released** for the exercise.

The [receipt check](../packages/receipt/src/index.ts) verifies token movement only. The browser stores a local marker; clearing storage or switching devices can bypass it. The marker neither updates a shared invoice system nor dispatches goods. If storage is unavailable, rely on the shared register and leave release on hold until reconciled.

## Recovery and independent checks

Keep the tab open during a wallet speed-up. After two confirmations the app can follow a replacement with the same sender, nonce, destination (including contract creation), calldata and value. Save the **mined** hash for the order or payment. If a cancellation or different call confirms, the receipt link points to that replacement. Review its effects and refresh before deciding whether to sign again.

After a reload or timeout, **Check submitted transaction** checks only the original hash. The tab saves no call details. If that hash never confirms, the form stays locked. Find the same sender and nonce in wallet history and the testnet explorer. Check the mined call, receipt and resulting order or payment independently. Only after resolving the outcome, close the pending tab and reopen the app in a fresh tab. Never resend to resolve an unknown outcome.

| Symptom                                      | Action                                                                                                                                                                                                                          |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Confirmation delayed                         | Save the hash. Use **Check submitted transaction** in the same account and tab. Check wallet history and explorer for replacements or reverts. Resolve the original outcome before signing again.                               |
| Transaction confirmed, plaintext unavailable | Retry the private read after processing. For a payment, give the supplier the original hash. For a claim, check the controller-to-holder wrapper event and updated statement. Do not repeat the transfer to fix a read failure. |
| Stale order or changed wallet                | Reconnect on chain 97, open the original creation hash and **Refresh**. Recheck role, phase, balances and allowance before continuing.                                                                                          |
| Funding stopped after dispatch               | Claims on allocated credits remain possible subject to token availability. Contact the registrar about pending shares; expiry cannot unwind them.                                                                               |

For independent historical evidence, open **Fund records**, select **Ethereum · Split** or **BSC · Combined** and run the receipt verification for that series. Choose **Check balances** separately for [archive snapshots](archives.md) of cash and pending shares before and after the event blocks. An unavailable archive leaves the balance check unresolved. These checks use [historical vault records](../packages/records/src/cases.ts). Keep those hashes separate from test orders, synthetic calculations and supplier receipts.
