# Window Two

**Confidential partial fund redemptions on BNB Smart Chain testnet, powered by Zama FHE.**

[Open Window Two](https://10234567z.github.io/window-two/) · [Verify the transactions](https://10234567z.github.io/window-two/evidence/) · [Film · 2:57](https://10234567z.github.io/window-two/demo/) · [Operating guide](docs/operating-guide.md)

A fund buys back some shares on Friday and the rest on Monday. Can a holder pay a supplier on Friday without handing over a fund statement?

Window Two lets four holders pool encrypted instructions. As the fund pays each installment, a holder can claim the proceeds from shares already sold. The remaining shares stay in the same order. A supplier can open the amount received and compare it with an unpaid invoice.

[![Window Two. Your cash, as it clears. A truck waits at a loading bay.](apps/web/public/window-two.png)](https://10234567z.github.io/window-two/)

## Two successful transactions. One paid invoice.

We ran two orders with the same public totals. In the second, we shifted **0.000001 share** from one holder to another. After the first installment, both buyers saw `10,000.00` in the rounded wallet preview.

| Test invoice | Exact buyer balance | Transfer status                                                                                              |                                                                                                  Supplier received |
| ------------ | ------------------: | ------------------------------------------------------------------------------------------------------------ | -----------------------------------------------------------------------------------------------------------------: |
| BAY-02-M     |       10,000.000000 | [Success](https://testnet.bscscan.com/tx/0x10194ea5c7c291a134a19580f4ae1712ce3a02db808ade7999997369282f8a65) | [10,000.000000](https://testnet.bscscan.com/tx/0x1541f5ba8d775a13e58352379eb57838c63a655f34e32aa4cd67fd637d73ed85) |
| BAY-02-C     |        9,999.999999 | [Success](https://testnet.bscscan.com/tx/0x0c33a1627cc29101d67e544d40e0fd00c1a0d3553f74937279ea59b50238f979) |      [0.000000](https://testnet.bscscan.com/tx/0xa90a84899d50044b118e0d2059b014dd754c0e5d4c64d5fbb7623b421383897f) |

Both invoices asked for 10,000 cUSDCMock. The app blocked the second payment. To test the supplier’s side, the [test operator](docs/testnet.md) deliberately submitted the underfunded request directly to the wrapper. Each transaction used 581,902 gas. Only the first transferred value.

One operator controlled all the test accounts. The balances above are private observations from [published synthetic inputs](docs/protocol.md#reproducible-ledger-fixtures). The suppliers **permanently disclosed both transfer results** for independent verification. The public receipts establish how much moved between those addresses. They cannot establish the buyers’ starting balances, the source of the funds or the terms of an invoice.

## Verify without a wallet

1. Open [Evidence](https://10234567z.github.io/window-two/evidence/) and select **Verify both receipts**. Each check follows the encrypted output of the original transfer through the supplier’s disclosure request to the signed amount accepted on chain.
2. Under **Trace a redemption**, verify each order. Inspect the four encrypted submissions, direct access grants, signed release, underlying cash movements and encrypted claim receipts. **Test private access** tries a fresh, unlisted address against one reservation. Only an explicit access denial counts as a refusal.
3. Compare [Fund records](https://10234567z.github.io/window-two/records/) with the [historical balances](docs/archives.md). Two Ethereum JAAA credits were **72 hours, 56 minutes and 12 seconds** apart, with two withdrawals in between. A separate BSC mainnet example combines two credits into one withdrawal.

The [field notes](docs/field-notes.md) explain how those observations informed the test. The orders use a dedicated mock fund, test tokens, fictional invoices and a compressed schedule. The historical funds are independent of Window Two.

## Run locally

Use Node.js 26 and npm from the repository root. No API key, database or funded wallet is needed for public verification.

```sh
npm ci
npm run verify
npm run dev
```

`verify` compiles Solidity and reads BSC testnet. It reconstructs [57 transactions](docs/evidence/transactions.json) and compares all six deployed runtimes with the compiler output, including constructor-specific constants. See the [verification guide](docs/evidence/README.md) for the exact checks and log positions. The development server prints the local address.

- **Try encryption:** [Privacy](https://10234567z.github.io/window-two/privacy/) creates temporary identities in the browser. A testnet node checks the encrypted input proofs with `eth_simulateV1` and discards the state.
- **Run a new order:** follow the [operating guide](docs/operating-guide.md) with an injected wallet, one registrar, four holders and test tBNB. The registrar supplies USDCMock. The [operator CLI](docs/testnet.md) is a separate, opt-in path for disposable test accounts.
- **Run the tests:** `npm test`, `npm run typecheck` and `npm run test:contracts`. The [reproduction guide](docs/reproducibility.md) covers the static Next.js export, browser tests, optional live checks and license notices.

## BSC testnet deployments

Chain ID **97**. Each order link opens the board using its creation transaction. Contract links open the verified source on Sourcify.

| Order                                                                                                                             | WindowTwo controller                                                                        | MockFund                                                                                    | Result  |
| --------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ------- |
| [First](https://10234567z.github.io/window-two/orders/#0xcd7c88defdb583ea6d5f5cc2ee957df56656333daec2be8ae8227e9390bcdb3c)        | [0x6d695f5E…99EC0](https://repo.sourcify.dev/97/0x6d695f5E2CF7503aFB3eBD947EDCc07240999EC0) | [0x8214ab89…8e04e](https://repo.sourcify.dev/97/0x8214ab89eD11b147B0CfFA6154930212DeA8e04e) | Settled |
| [Control](https://10234567z.github.io/window-two/orders/#0xcc52b0dbcb3aefed94b055a763b7e41865ec5517cd4cd15630de81a2aff9fc09)      | [0x95C88527…16a4F](https://repo.sourcify.dev/97/0x95C8852757eB3FA9255Ae227773af8f6FF216a4F) | [0x7ddA9266…37D5E](https://repo.sourcify.dev/97/0x7ddA9266C38E954B1c46be909c12d1B784E37D5E) | Settled |
| [Concentrated](https://10234567z.github.io/window-two/orders/#0x3bc30a3702a27c385cc70696e990a790333a6b35fb03580afab3770b6815aef6) | [0xD19F6bA1…ec0F2](https://repo.sourcify.dev/97/0xD19F6bA1791Bf87ceE8a8916aAf5Bb3008cec0F2) | [0x27Fe196c…22393](https://repo.sourcify.dev/97/0x27Fe196cC928BC2E3b6033A605348678fDF22393) | Voided  |

Each settled order sold 48,000 shares for 50,612.469525 USDCMock, then 332,500 shares for 350,779.734707. The concentrated order released zero and returned reservations before funding. [All addresses, hashes and order IDs](docs/evidence/orders.json) are available as JSON.

## How the contracts work

1. **Reserve.** Every listed holder submits a signer-bound encrypted `uint64`, even for zero. Sealing makes one result publicly decryptable: the total if it is between 1,000 and 900,000 shares inclusive and the two smallest reservations together cover at least 20% of the largest. Otherwise the result is zero.
2. **Fund and allocate.** The controller checks Zama’s decryption signatures. For an admitted order, it measures fresh cash through the fund and wraps it into cUSDCMock. Two transactions allocate shares and cash under encryption. Differences of cumulative, rounded totals conserve every six-decimal unit. Cash follows shares actually sold.
3. **Claim and pay.** A claim reduces unpaid credit by the wrapper’s encrypted **actual transfer**. A zero transfer leaves the debt intact. Paying a supplier is a separate transaction. The supplier checks the canonical event and opens the amount with its own wallet.

See the [protocol](docs/protocol.md) for the formulas, permissions, rounding trade-offs and recovery rules.

| Source                                                    | Responsibility                                                     |
| --------------------------------------------------------- | ------------------------------------------------------------------ |
| [apps/web](apps/web)                                      | Next.js desk, wallet sessions, verification and film               |
| [contracts](contracts)                                    | Solidity controller, mock fund, interface and isolated Forge tests |
| [fhe](packages/fhe) · [settlement](packages/settlement)   | Zama sessions, order authentication, execution and reconciliation  |
| [receipt](packages/receipt) · [records](packages/records) | Confidential payment receipts and public mainnet records           |
| [ledger](packages/ledger) · [operator](packages/operator) | Integer reference calculations and resumable testnet runs          |
| [scripts](scripts) · [browser tests](tests/web)           | Compilation, network verification, export checks and Playwright    |

## Limits

This is a testnet application for funds whose terms permit interim payouts. The registrar sets prices and timing, can read every statement and can leave shares pending after dispatch. Holders can read their own statements. Addresses, timing, group totals and underlying payments remain public. Related wallets and colluding holders can reveal positions by inference.

Verification depends on RPC data, Zama services and the upgradeable token wrapper. The browser’s shipment marker is local. A real supplier needs a shared register to prevent receipt reuse. No real fund, shipping system or customer money is connected.

Original software is [MIT licensed](LICENSE). Review the [third-party notices](THIRD_PARTY_NOTICES.md), including Zama’s separate patent terms.
