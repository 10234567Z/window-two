# Window Two protocol

One [controller](../contracts/WindowTwo.sol) coordinates a single redemption for four holders. Its [mock fund](../contracts/MockFund.sol) tracks 3,200,000 nontransferable shares. The registrar supplies test cash installment by installment. Holders can collect each credit or let credits accumulate. A subsequent supplier payment is an independent token transfer.

All order quantities use six decimals. One atom is `0.000001` share or token. Use integer atoms for comparisons and products wide enough to avoid truncation before division. See the [contract interface](../contracts/IWindowTwo.sol) and [operating guide](operating-guide.md).

## Admission and disclosure

Deployment fixes four distinct nonzero holder addresses, their order, a separate nonzero registrar and a deadline 86,400 seconds after creation. Each slot has 800,000 shares. A holder submits one encrypted `uint64` with a proof bound to the sender and controller, including for zero. The contract caps the reservation at inventory; the web form rejects excess. A missing statement handle means no value has been recorded. An encrypted zero has a handle.

At sealing, let `T` be the sum of actual reservations, `L` the largest and `S` the second largest, counting ties. The public decryption result is:

```text
T  if 1,000 ≤ T ≤ 900,000 shares and 5 × (T − L − S) ≥ L
0  otherwise
```

The two smallest slots must together cover at least 20% of the largest. For example, `(5,000, 2,000, 1,000, 0)` passes at equality; reducing the third by one atom fails. One or two positive reservations cannot qualify. The check runs once, irrespective of slot order. Only the selected result becomes publicly decryptable; zero does not identify which condition failed. Permission survives expiry, even if nobody dispatches.

This screen limits concentration by address. It cannot establish independent ownership. Three colluding holders can subtract their amounts from a released total to recover the fourth. Repeated groups, related wallets, known zero instructions and payment timing can also reveal positions.

## State transitions

| From                        | Call and authority                        | Effect                                                                                                                                                                                   |
| --------------------------- | ----------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `Intake`                    | `reserve`, listed holder                  | Record reserved and remaining shares, free inventory and zero credit and receipts. Stay in `Intake`.                                                                                     |
| `Intake`                    | `seal`, anyone after all four submissions | Publish the masked result handle; enter `Sealed`.                                                                                                                                        |
| `Sealed`                    | `dispatch`, anyone                        | Verify signatures over the release handle and ABI-encoded value. Zero voids; a qualifying total creates one fund request and initializes `totalShares` and `pendingShares` in `Pending`. |
| `Intake` or `Sealed`        | `expire`, anyone                          | Enter `Voided`. Both void paths restore submitted holders’ free shares, zero remaining and preserve historical reservations.                                                             |
| `Pending`                   | `fund`, registrar                         | Collect and wrap cash, retire sold shares, reduce pending, increase gross cash and append a one-based fill. Enter `Funded`.                                                              |
| `Funded`                    | `allocateShares`, anyone                  | Record per-holder sales and residual shares. Enter `SharesAllocated`.                                                                                                                    |
| `SharesAllocated`           | `allocateCash`, anyone                    | Add each allocation to outstanding credit. Return to `Pending` if shares remain; otherwise enter `Settled`.                                                                              |
| After first cash allocation | `claim`, holder                           | Request the caller’s entire current credit. Update credit and cumulative receipts by the actual transfer. Phase stays unchanged.                                                         |

Reserve, seal and dispatch require a block timestamp strictly before the deadline. Expiry requires a transaction at or after it. After dispatch there is no cancellation, funding deadline, price oracle or guaranteed next fill. Claims remain available during subsequent fills and after settlement. `Settled` means all proceeds have been allocated; unpaid credits may remain.

## Backing and allocation

The constructor accepts BSC testnet (97) and local testing (31337). Chain 97 pins these addresses:

| Component                                 | Address                                      |
| ----------------------------------------- | -------------------------------------------- |
| USDCMock underlying                       | `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC` |
| cUSDCMock wrapper proxy                   | `0xbD875FBC6048461f703691793049Da082CeF9e78` |
| Implementation expected by the web client | `0xc2200ccdB8900A7678F0223528536332c2496795` |

For a fill, let `B` be pending shares before funding, `Q` shares sold and `C` fresh cash. Require `0 < Q ≤ B`, `C > 0` and lifetime gross cash at most 1,000,000 USDCMock. A partial fill must leave at least one cash atom of capacity. Claims never replenish capacity.

1. The controller checks the pair, six decimals and rate one. It pulls `C` from the registrar directly into the fund. The fund books only a measured increase, retires `Q` and pays `C` to the controller in the same transaction. Prior deposits cannot substitute for the new payment.
2. The controller checks fund pending, claimable and balance deltas. It checks wrapper backing against inferred supply and the supply ceiling, approves exactly `C`, wraps to itself and clears the approval. It requires matching balance and supply changes and an initialized encrypted mint handle.
3. Two separate allocation transactions use the original roster order. For each slot `i`, `Pᵢ` is the sum of **pre-fill remaining** shares through that slot. Start both cumulative values at zero before slot 1:

```text
soldThroughᵢ = floor(Pᵢ × Q / B)
soldᵢ        = soldThroughᵢ − soldThroughᵢ₋₁
cashThroughᵢ = floor(soldThroughᵢ × C / Q)
creditAddedᵢ = cashThroughᵢ − cashThroughᵢ₋₁
```

Cash follows integer shares actually sold. The final prefix equals `B`, so the differences sum to exactly `Q` and `C`. A slot with no sale earns no cash. Later slots can benefit from rounding, especially across many small fills. The registrar controls fill size, timing and implied price.

### Reconcile at one block

- Fund `free + pending + retired = 3,200,000` shares. After dispatch, `pending = pendingShares` and `retired = totalShares − pendingShares`. Fund `claimable` returns to zero after funding.
- For each submitted holder outside `Voided`, `free + remaining + cumulative allocated sales = 800,000`. In `Funded`, private balances still sum to `B` for remaining shares while public pending is `B − Q`. After share allocation, remaining balances sum to pending.
- Each holder’s `credit + received` equals cumulative allocated cash. Across holders, this equals `collectedCash` less the latest `C` while in `Funded` or `SharesAllocated`. A claim moves only the wrapper’s actual return from credit to received. A successful zero transfer leaves the debt intact.
- Assuming correct token behavior and no unrelated deposits, controller wrapped balance equals unpaid credit plus any funded cash awaiting allocation. Later wallet spending changes neither `received` nor the order ledger.

## Access and trust boundaries

| Reader    | Visibility                                                                                                                                                                                |
| --------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Public    | Roster, registrar, submissions, timing, gas, encrypted handles, release result once sealed, dispatched totals, fill quantities, underlying cash movements, claim and payment endpoints.   |
| Holder    | Own statement and allocation rows via the controller; own token balance and transfer amounts via the wrapper.                                                                             |
| Registrar | All submitted statements and allocations, including cumulative receipts, and each `fills(i).wrapped` mint handle. This role alone grants no access to a holder’s later supplier payments. |
| Supplier  | As recipient, can open the payment amount. Receipt access grants no order statement rights.                                                                                               |

The controller keeps cumulative allocation prefixes internal and grants the wrapper transient access to a fresh payout handle. Statement permissions persist. Either payment endpoint can permanently disclose a transfer through the token. The [browser session](../packages/fhe/src/session.ts) keeps credentials and decrypted values in memory. Disconnecting clears local session access; it cannot revoke protocol permissions or copies already made. RPC and relayer services can observe request metadata, including IP addresses.

The controller cannot synchronously compare encrypted mint plaintext to backing. It relies on the wrapper’s one-for-one mint and honest transfer returns. The [client checks](../packages/settlement/src/token.ts) additionally inspect the proxy implementation, protocol ID `10001`, pause state, observers, blocked accounts and available capacity before sensitive writes. These checks are snapshots. Administrators can upgrade, restrict transfers or change observer access. Availability and correctness also depend on the wallet, RPC, FHE computation, access control, relayer and decryption services.

The [receipt verifier](../packages/receipt/src/index.ts) checks chain 97, success, two confirmations, canonical block and transaction position, and exactly one matching wrapper `ConfidentialTransfer` for the specified endpoints. It validates log location and encrypted handle format. `openReceipt` requires an endpoint, decrypts using the wrapper, rechecks the event and compares exact atoms. Only equality yields `ship`. A failed read has no outcome. This check trusts RPC data and establishes neither invoice identity, payment provenance from a particular order nor single use.

## Reproducible ledger fixtures

These are synthetic inputs to the [plaintext ledger](../packages/ledger/src/index.ts). Run `node --import tsx --test packages/ledger/test/ledger.test.ts` from the installed repository root to check the [vectors](../packages/ledger/src/examples.ts) against the [expected results](../packages/ledger/test/ledger.test.ts). `allocate` models a single calculation, including zero/zero as a no-op. `allocateSequence` enforces admission, positive installments and room for the final payment.

Both cases release **380,500.000000 shares**. Control moves one share atom from holder 1 to holder 2. Fill 1 sells **48,000.000000** for **50,612.469525**. Fill 2 sells the remaining **332,500.000000** for **350,779.734707**. Total credit is **401,392.204232** in each case.

| Case    | Holder |       Reserved |        Sold 1 |      Credit 1 | Remaining after 1 = sold 2 |       Credit 2 | Lifetime credit |
| ------- | -----: | -------------: | ------------: | ------------: | -------------------------: | -------------: | --------------: |
| Main    |      1 |  75,179.101828 |  9,483.828877 | 10,000.000000 |              65,695.272951 |  69,306.978698 |   79,306.978698 |
| Control |      1 |  75,179.101827 |  9,483.828876 |  9,999.999999 |              65,695.272951 |  69,306.978698 |   79,306.978697 |
| Main    |      2 | 122,680.898172 | 15,476.171123 | 16,318.484153 |             107,204.727049 | 113,098.483349 |  129,416.967502 |
| Control |      2 | 122,680.898173 | 15,476.171124 | 16,318.484154 |             107,204.727049 | 113,098.483349 |  129,416.967503 |
| Both    |      3 | 182,640.000000 | 23,040.000000 | 24,293.985372 |             159,600.000000 | 168,374.272660 |  192,668.258032 |
| Both    |      4 |       0.000000 |      0.000000 |      0.000000 |                   0.000000 |       0.000000 |        0.000000 |

Both first credits for holder 1 preview as `10,000.00`. With an otherwise empty wallet and a full first claim, main covers a `10,000.000000` invoice. Control is short `0.000001`; the payer form stops before submission. Neither fixture supplies a payment receipt. All remaining shares reach zero after fill 2.

## Historical evidence

The [historical series](../packages/records/src/cases.ts) are independent public vault observations. Ethereum JAAA/USDC records two withdrawals between two claimable events for a combined 3,805,000 shares requested. BSC mainnet JAAA/USDT records two credits followed by a combined withdrawal. USDC uses six decimals; the historical BSC USDT uses eighteen.

The [record verifier](../packages/records/src/index.ts) compares network, block, timestamp, receipt and position, then checks a [digest of selected logs](../packages/records/src/logs.ts), including a matching token transfer for withdrawals. The separate [archive check](archives.md) samples available cash and pending shares at the block before each event and at the end of the event block. These observations illustrate settlement timing; they neither authenticate the synthetic fixtures nor establish a connection between the vaults and the mock fund.
