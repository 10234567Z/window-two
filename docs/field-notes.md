# Selling fund shares: what can you spend on Friday?

You’re selling fund shares and a supplier’s invoice is due Friday. Your fund allows partial payouts. On Friday it buys some of your shares, and you collect **10,000.000000 cUSDCMock** in your wallet. You pay the supplier in a separate transaction. On Monday the fund buys your remaining shares at a new price, and you collect the rest from the same order.

This BSC testnet example uses fictional invoices and tokens with no real monetary value. The fund decides when to buy the shares and at what price.

## A separate test: what if the buyer is just short?

A different buyer owed another supplier the same **10,000.000000 cUSDCMock**. Both wallet previews rounded to **10,000.00**, but this buyer had **9,999.999999**. The app checked all six decimal places and blocked the payment. To test the supplier’s receipt check, the test operator deliberately sent the full request directly to the confidential test token.

Both transactions showed **“Success”** because the token ran both requests. Each used **581,902 gas**. This token moves the full amount or zero and encrypts the result. The first supplier received **10,000.000000**. Because the second buyer was **0.000001** short, the second supplier received **0.000000**.

That leaves a supplier with a practical question: what evidence is good enough to release the goods?

## Where the money becomes available

Window Two starts one step upstream, with a fund redemption paid in installments. Two public vault histories illustrate why a treasury needs to track credits and withdrawals separately.

On Ethereum, two JAAA/USDC redemption requests on Friday, October 30, 2026 totaled 3,805,000 shares. The vault recorded 506,124.695250 USDC as claimable that afternoon. Two withdrawals followed, one on Saturday and one on Monday, before the next claimable event on Monday afternoon.

Those withdrawals totaled **506,125.695245 USDC**, exceeding Friday’s credit by **0.999995 USDC**. Where did the extra come from? [Historical balance checks](archives.md) show that one of the two request controllers already had exactly that much available before Friday’s credit. After Monday’s withdrawal, both had exhausted their available cash and both still had shares pending.

On BSC mainnet, the JAAA/USDT sequence ran the other way: credits on April 21 and 28 preceded a single April 29 withdrawal covering their combined share count.

The [record verifier](../packages/records) checks block timestamps, transaction positions and selected logs, including token transfers for withdrawals. The balance checks sample the vault before and after each event. Neither tells us how anyone spent the proceeds.

## How one millionth reaches the invoice

Window Two models that gap between collecting cash and finishing a redemption. We used a mock fund, [published test inputs](protocol.md#reproducible-ledger-fixtures) and separate wallets controlled by one test runner. “Friday” and “Monday” label two installments in a compressed run. The experiment has no connection to either live vault.

We divided the [two Ethereum request sizes](../packages/records/src/cases.ts) by ten to set the installments for one pooled order: 48,000 and 332,500 shares. We used the same scale for the two cash credits, rounding to six decimals. Monday’s 3,507,797.347068 USDC became 350,779.734707 USDCMock. The four individual instructions and the invoice amounts are fictional.

Four holders submit encrypted share instructions, including one zero. Using Zama’s FHEVM, the controller makes a single result publicly decryptable: the total if it falls between 1,000 and 900,000 shares inclusive and the two smallest positions together cover at least 20% of the largest; otherwise zero. This checks concentration across addresses. It cannot establish independent ownership.

Both buyers’ orders qualify at 380,500 shares each. A third test order with the same total concentrated 98% in one address. It released zero and was voided.

On Friday the registrar funds a sale of 48,000 shares for 50,612.469525 USDCMock in each qualifying order. The controller wraps the proceeds and allocates them in two passes.

Working down a fixed roster, the controller calculates how much of the sale belongs to the first holder, then the first two together, and so on, in proportion to their pending shares. It rounds each running total down to a millionth of a share. Each holder gets the difference between successive totals. The same rule splits cash to six decimals, weighted by shares actually sold. Every unit reconciles to the funded totals, though rounding can favor later holders.

Move just 0.000001 share from the first instruction to the second. The first holder’s Friday credit falls from **10,000.000000** to **9,999.999999**. In each run that first holder is the buyer and claims into a wallet with no prior cUSDCMock balance. Both buyers still have 65,695.272951 shares pending. Those shares sell at a different price on Monday, too late for Friday’s invoice. The registrar controls the timing and price of each installment.

## What the supplier can verify

On a claim, the controller subtracts the wrapper’s encrypted **actual transfer** from outstanding credit and adds it to cumulative receipts. A zero transfer leaves the debt intact. Holders can read their own statements. The registrar can reconcile all four, but that role grants no access to subsequent supplier payments. Addresses, timing and aggregate fills remain public. Three holders who share their instructions can infer the fourth from a qualifying total.

The supplier can open its own transfer. That permission grants no access to the buyer’s fund statement. In this experiment anyone can also calculate the buyer’s sale from the published test inputs. After two confirmations, the verifier checks the canonical receipt for a single matching wrapper transfer, decrypts its amount, then rechecks the event. Only exact equality with the invoice yields `ship`. A mismatch yields `hold`. A failed read yields no decision.

For this experiment, we used the supplier wallets to make both transfer amounts permanently public. On the [Evidence page](https://10234567z.github.io/window-two/evidence/), choose **Verify both receipts**. The verifier matches the encrypted result identifier in each `ConfidentialTransfer` to its later `AmountDisclosed` event. You can also [check the logs by hand](evidence/README.md#follow-one-supplier-payment-by-hand).

That establishes how much moved between those addresses: [10,000](https://testnet.bscscan.com/tx/0x10194ea5c7c291a134a19580f4ae1712ce3a02db808ade7999997369282f8a65) in one case and [zero](https://testnet.bscscan.com/tx/0x0c33a1627cc29101d67e544d40e0fd00c1a0d3553f74937279ea59b50238f979) in the other. Before releasing the goods, a supplier still needs to match the receipt to one unpaid invoice and prevent reuse.

[Source code and reproducible calculations](https://github.com/10234567z/window-two)
