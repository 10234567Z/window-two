# Optional historical balance check

From the repository root, run `node --import tsx packages/records/test/archive.ts`.
The script reads Ethereum mainnet through `https://eth-mainnet.public.blastapi.io`
and BSC mainnet through `https://bsc.rpc.sentio.xyz`. To cross-check with two other
public archive providers:

```sh
ETH_RPC=https://eth.drpc.org BSC_RPC=https://bsc-mainnet.public.blastapi.io \
  node --import tsx packages/records/test/archive.ts
```

The script also checks that responses allow the GitHub Pages origin
`https://10234567z.github.io`. It exits unsuccessfully if either case fails.
No wallet, credentials, signing or transactions are needed.

`verifyArchive(client, kind)` from `@window-two/records` takes a viem public client
and an `ArchiveKind` (`"weekend"` or `"combined"`). It verifies both pinned
`RedeemRequest` receipts with the same checks as `verifyEvent`, then reads the
indexed controllers in request order. The Ethereum requests identify two
controllers; both BSC requests identify the same one. The RPC sees these public
addresses in call data. Keep raw RPC errors out of the UI.

For every event in [the records](../packages/records/src/cases.ts), the verifier
checks `maxWithdraw(controller)` and `pendingRedeemRequest(0, controller)`
at the end of the previous block and at the end of the event block. It compares
each controller separately with [the pinned values](../packages/records/src/archive.ts)
before returning totals. These are point samples from an RPC, with no proof of
continuous balances between samples. Missing history, rate limits and mismatches
reject the check; each invocation reads anew. Run `npm run smoke -w @window-two/records`
separately to verify all credit, withdrawal and transfer logs.

## Observations

All numbers below are atomic units. Cash uses six decimals on Ethereum (USDC)
and 18 on BSC (USDT). Shares use six on both. Each preceding block matched
the prior row's balances.

| Ethereum block | Event               |          Cash | Pending shares |
| -------------: | ------------------- | ------------: | -------------: |
|       26301899 | Opening             |        999995 |              0 |
|       26301900 | Request 1           |        999995 |   480000000000 |
|       26303088 | Request 2           |        999995 |  3805000000000 |
|       26306373 | First credit        |  506125695245 |  3324999999999 |
|       26309810 | Saturday withdrawal |   63847530543 |  3324999999999 |
|       26326458 | Monday withdrawal   |             0 |  3324999999999 |
|       26328176 | Second credit       | 3507797347068 |              0 |

At 26306372 one controller already had 999995 available. The first credit
added 506124695250. Both controllers still had pending shares after collecting
all available cash. The Ethereum check ends at the second credit.

| BSC block | Event               |                  Cash | Pending shares |
| --------: | ------------------- | --------------------: | -------------: |
|  93729746 | Opening             |                     1 |              0 |
|  93729747 | Request 1           |                     1 |      132402986 |
|  93864294 | First credit        | 136462421364318621494 |              0 |
|  95071671 | Request 2           | 136462421364318621494 |       17354983 |
|  95226681 | Second credit       | 154368929549284265586 |              0 |
|  95262907 | Combined withdrawal |                    84 |              0 |

The two credits added 154368929549284265585. Between 95262906 and 95262907
the balance fell by 154368929549284265502, one atom more than the recorded
transfer of 154368929549284265501. The opening atom matters. These two vault
views alone cannot establish the manager's rounding algorithm.

`ArchiveResult` contains `kind` and eight `bigint` fields: `openingCash`,
`creditedCash` (increase before the first withdrawal), `beforeWithdrawal`,
`withdrawnCash` (sum from the pinned withdrawal records), `afterWithdrawal`
and `pendingShares` (both immediately after the last included withdrawal),
then `closingCash` and `closingPendingShares` at the last included event.
