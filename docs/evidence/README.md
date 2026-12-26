# Verify the settlement records

In the Friday example on **BSC testnet (chain 97)**, an investor sells shares in a fund that allows partial payouts. The investor collects Friday’s proceeds, then pays a supplier in a separate transaction. On Monday the fund buys the remaining shares and the investor collects the rest from the same order.

## Why do both supplier transactions say “Success”?

The second transaction was a separate test. Both fictional invoices asked for **10,000.000000 cUSDCMock**. A different buyer had **9,999.999999**, just **0.000001** short. The app blocked the payment. The test operator deliberately sent the request directly to the confidential test token to see what the supplier could verify.

**“Success” means the token ran the request.** Both calls ran. This token moves the full amount or zero and encrypts the result. The suppliers disclosed those results so anyone can check how much arrived:

- **Friday example** (`main`, BAY-02-M): the supplier received **10,000.000000 cUSDCMock**.
- **Separate test** (`control`, BAY-02-C): the supplier received **0.000000 cUSDCMock**.

On the app’s [Evidence page](https://10234567z.github.io/window-two/evidence/), choose **Verify both receipts**. Under **Check the fund order**, select each order and choose **Verify order**. These checks read the chain without connecting a wallet. For the full index of contract calls, use the CLI below.

## Check the full index

From the repository root with Node.js 26 and npm:

```sh
npm ci
npm run verify
```

The [verifier](../../scripts/verify-transactions.ts) compiles the contracts automatically through `preverify`. It checks 57 distinct transactions (25 main, 25 control, 7 concentrated), reads their blocks and receipts, and compares the reconstructed [transaction index](transactions.json) and [browser records](orders.json) with the published files. A mismatch exits nonzero. No signing keys or test tokens are needed.

After compilation, run the CLI directly to save just the verified rows as JSON. Progress goes to stderr.

```sh
npx tsx scripts/verify-transactions.ts --json > verified.json
```

`at` is the UTC block timestamp. Friday and Monday label installments on a compressed schedule. Within each order, use block number and transaction index to resolve ties. Orders can overlap. Sum `gas × priceWei` per row and divide the total by `10^18` for tBNB. The 57 indexed deployments and calls used **44,881,600 gas** and cost **0.00448816 tBNB** in total. This excludes gas top-ups and off-chain costs.

## Follow one supplier payment by hand

Open `main.supplier` in [orders.json](orders.json). For all three calls, check success, increasing chain position and the cUSDCMock proxy as both transaction target and event emitter: `0xbD875FBC6048461f703691793049Da082CeF9e78`.

1. Open the [buyer’s transfer](https://testnet.bscscan.com/tx/0x10194ea5c7c291a134a19580f4ae1712ce3a02db808ade7999997369282f8a65#eventlog). Find `ConfidentialTransfer` at block log index **15** (`0xf`). Match topics 1 and 2 to `from` and `to` (last 20 bytes). Copy topic 3, the encrypted **result** handle. The input to `confidentialTransfer` contains a different handle for the requested amount.
2. Open the [supplier’s request](https://testnet.bscscan.com/tx/0x6d71bb1e2810aa3a3c648f8d046c71da9880e9b1fec874bfa8c947683f0caf1b#eventlog). The supplier (`to`) called `requestDiscloseEncryptedAmount` with that result handle. Check `AmountDiscloseRequested`: topic 1 is the handle and topic 2 is the supplier.
3. Open the [supplier’s disclosure](https://testnet.bscscan.com/tx/0x1541f5ba8d775a13e58352379eb57838c63a655f34e32aa4cd67fd637d73ed85#eventlog). Check `discloseEncryptedAmount` for the same handle, amount and a nonempty proof. In `AmountDisclosed`, topic 1 must match the handle. Decode the data word as an unsigned integer: `10000000000` divided by `1000000` gives **10,000 cUSDCMock**.

Repeat with the control [transfer](https://testnet.bscscan.com/tx/0x0c33a1627cc29101d67e544d40e0fd00c1a0d3553f74937279ea59b50238f979#eventlog), [request](https://testnet.bscscan.com/tx/0xf016f21e4d3bd289b7e9aa3da91cfd2ae13fa7eb0a00d12ce1ad6952eafad1fe#eventlog) and [disclosure](https://testnet.bscscan.com/tx/0xa90a84899d50044b118e0d2059b014dd754c0e5d4c64d5fbb7623b421383897f#eventlog). The final data word is zero. The [payment checks](../../packages/settlement/src/published.ts) also verify the proxy’s [implementation slot](../../packages/settlement/src/token.ts) at each of the three blocks.

| Order   | Transfer block · log | Request block · log | Disclosure block · log |
| ------- | -------------------- | ------------------- | ---------------------- |
| Main    | 150692312 · 15       | 150696112 · 1       | 150696128 · 1          |
| Control | 150693868 · 15       | 150696322 · 2       | 150696338 · 1          |

## Trace the signed releases and claims

Use each order’s `seal` and `dispatch` hashes in [orders.json](orders.json). Match the `Sealed` handle to the sole handle in `PublicDecryptionVerified`. The [controller](../../contracts/WindowTwo.sol) checks the decryption signatures on chain with `FHE.checkSignatures`. The CLI matches the accepted value to the dispatch input, subsequent event and contract state.

- **Main and control:** each dispatched 380,500 shares. The two installments sold 48,000 and 332,500 shares for 50,612.469525 and 350,779.734707 USDCMock respectively. Both settled with zero pending. For each `fund` call, [follow the backing](../../packages/settlement/src/backing.ts) from registrar through fund and controller to wrapper, then match the mint handle across `ConfidentialTransfer`, `Wrap` and `Funded`.
- **Concentrated:** the signed release was zero, followed by `Voided` and no funding. The controller releases the total only when it is within 1,000–900,000 shares and five times the sum of the two smallest reservations covers the largest. Zero alone cannot identify which condition failed.
- **Claims:** each settled order lists five calls, including a repeat. Match the controller-to-holder `ConfidentialTransfer` handle to the following `Claimed` event in the same receipt. [This check](../../packages/settlement/src/claim.ts) reveals no individual amount, even for the repeat. A later supplier payment cannot establish which claim funded it.

## Authenticate the deployed code

Each link opens a Sourcify exact match on chain 97. Compare the full addresses with `controller` and `fund` in [orders.json](orders.json).

| Order        | WindowTwo                                                                                                             | MockFund                                                                                                              |
| ------------ | --------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- |
| Main         | [0x6d695f5E2CF7503aFB3eBD947EDCc07240999EC0](https://repo.sourcify.dev/97/0x6d695f5E2CF7503aFB3eBD947EDCc07240999EC0) | [0x8214ab89eD11b147B0CfFA6154930212DeA8e04e](https://repo.sourcify.dev/97/0x8214ab89eD11b147B0CfFA6154930212DeA8e04e) |
| Control      | [0x95C8852757eB3FA9255Ae227773af8f6FF216a4F](https://repo.sourcify.dev/97/0x95C8852757eB3FA9255Ae227773af8f6FF216a4F) | [0x7ddA9266C38E954B1c46be909c12d1B784E37D5E](https://repo.sourcify.dev/97/0x7ddA9266C38E954B1c46be909c12d1B784E37D5E) |
| Concentrated | [0xD19F6bA1791Bf87ceE8a8916aAf5Bb3008cec0F2](https://repo.sourcify.dev/97/0xD19F6bA1791Bf87ceE8a8916aAf5Bb3008cec0F2) | [0x27Fe196cC928BC2E3b6033A605348678fDF22393](https://repo.sourcify.dev/97/0x27Fe196cC928BC2E3b6033A605348678fDF22393) |

The CLI works independently of Sourcify. It [checks creation bytecode and constructor arguments](../../packages/settlement/src/identity.ts), derives the controller from the registrar and deployment nonce, and checks the fund created by the controller at nonce 1. It [fills compiler-reported immutable slots](../../scripts/transactions/runtime.ts), compares all six runtimes byte for byte with `eth_getCode` and prints their Keccak-256 hashes.

## Privacy, assumptions and unavailable data

The [access check](../../packages/settlement/src/access.ts) reads direct persistent grants at a snapshot. For each reservation, the controller, holder and registrar have access; the other three holders do not. The release is publicly decryptable; individual reservations, allocations and claims remain encrypted. **Try an unlisted wallet** separately tests one fresh address against the first main reservation. A denial says nothing about delegated access, untested addresses or future grants.

Addresses, timing, totals and published results are public and can support inferences. The checks rely on accurate RPC responses, the token implementation and the FHE network’s signature and access controls. The encrypted requests, reported balance shortfall, invoice terms and shipping decisions cannot be independently established from these receipts.

If the explorer is unavailable, use `eth_getTransactionByHash` and `eth_getTransactionReceipt` with the indexed hashes. The app and CLI try several [public RPCs](../../packages/settlement/src/network.ts) when a node returns a missing record. For historical storage, they also try Sentio and dRPC at the original block height. A reverted receipt or a different implementation ends the check. If the required data remains unavailable, retry later. An incomplete read cannot establish a payment or a denial of access.
