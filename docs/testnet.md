# Running the test orders

Use only dedicated BSC testnet accounts. This optional CLI operates every role locally to test the full accounting cycle; the [web workflow](operating-guide.md) uses separate wallet connections. The synthetic instructions, holder order and expected outcomes are public [test vectors](protocol.md#reproducible-ledger-fixtures). Never use these accounts, scripts or test assets for real funds.

## Setup

From a clean checkout on Linux or macOS with Node.js 26:

```sh
npm ci
npm run testnet -- init
npm run testnet -- status
```

`init` generates 16 independent keys once, under `~/.local/share/window-two/testnet-97.json`. The file is unencrypted, mode `0600`, inside an owner-only directory. Keep the entire directory private. **Do not import keys, commit this file or share it.** The site never reads this file. `status` prints the disposable registrar address, tBNB balance, wrapper settings and existing orders.

Use the [BSC faucet](https://docs.bnbchain.org/bnb-smart-chain/developers/faucet/) for testnet tBNB on chain 97. Fund the registrar only. It covers its own transactions and small gas transfers to participating test wallets, making those wallets publicly linkable. Costs vary with the network. The CLI refuses gas prices above 0.3 gwei, transaction gas limits above 12 million, and transfers of more than 0.001 tBNB per top-up.

## Run one stage at a time

Every command below with `--broadcast-97` can send real **testnet** transactions. Without this flag `run` rechecks previously recorded steps and stops at the first missing transaction. `check` and `status` never submit transactions. The CLI signs private reads only with its own disposable accounts. It prints synthetic amounts for verification.

```sh
npm run testnet -- run main dispatch --broadcast-97
npm run testnet -- run main friday --broadcast-97
npm run testnet -- run main claim --broadcast-97
npm run testnet -- run main pay --broadcast-97
npm run testnet -- run main monday --broadcast-97
npm run testnet -- run main close --broadcast-97
npm run testnet -- check main
```

Each stage includes the earlier steps, so `run main close` can also run the complete sequence. The two installment names refer to the scenario; there is no simulated chain clock or mandatory weekend delay. The dispatch deadline is measured in real block timestamps.

| Stage      | Effect                                                                                                                                          |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------- |
| `create`   | Check fresh token wallets, deploy directly and authenticate the creation hash.                                                                  |
| `seal`     | Add four encrypted reservations and seal the selected release handle.                                                                           |
| `dispatch` | Read the signed result, compare it with the reference policy and submit it. Verify holder access and an explicit denial to an unrelated signer. |
| `friday`   | Mint only missing test cash, approve, fund, allocate shares, allocate cash and reconcile.                                                       |
| `claim`    | Holder 1 claims the first credit. Check the wrapper receipt.                                                                                    |
| `pay`      | Attempt the invoice and open the actual receipt with the supplier.                                                                              |
| `monday`   | Fund and allocate the remaining shares on the same order.                                                                                       |
| `close`    | Claim the remaining credits, check a repeat claim for zero, compare wallet balances and reconcile.                                              |

`check` is intended for completed allocation checkpoints and verified voids. A partially allocated payment has distinct public and private states. Finish both allocation steps before reconciling. The check compares the public mock fund, mint receipts and private allocations against the integer ledger. It checks that each holder’s unpaid credit plus cumulative receipts equals their entitlement, and compares holder 1’s direct read with the registrar’s statement. The `run` stages separately open the individual claim and supplier transfer receipts.

### Concentration and payment controls

```sh
npm run testnet -- run concentrated dispatch --broadcast-97
npm run testnet -- run control claim --broadcast-97
npm run testnet -- run control pay --broadcast-97 --allow-zero-payment
npm run testnet -- run control close --broadcast-97 --allow-zero-payment
```

The concentrated order must void at dispatch and restore all four inventories. The control uses distinct buyer and supplier wallets. It moves one share atom between two instructions. The normal payment builder must refuse the invoice. Only `--allow-zero-payment` permits the operator to exercise the underlying wrapper directly, after checking the exact one-atom deficit. Reusing that flag when resuming a later stage rechecks any existing payment. It never enables this behavior in the web app.

## Interruption and recovery

- The [journal](../packages/operator/src/journal.ts) saves each expected hash, nonce, parties, native value and calldata digest **before** the RPC call. Keep these files with the test keys. A timeout can occur after a transaction was accepted.
- Check the original hash on [BscScan testnet](https://testnet.bscscan.com/). Rerun the same stage after a successful transaction or a temporary read failure. The runner reopens each receipt and checks the canonical transaction position. A slow decryption is a read retry.
- A missing or reverted journaled transaction stops the run. Review the nonce and chain history. Never delete an entry merely to make a payment retry. A crash can leave `executing-97.lock`; check the recorded PID and outstanding transactions before removing a stale lock.
- Do not interact with these orders from another signer while the runner operates. If another party has already advanced a permissionless phase, inspect it on the web board before deciding how to continue.
- `close` checks the dedicated wallet balances assuming no unrelated transfers. All normal stages keep transfer amounts encrypted. The sealed admission result is publicly decryptable by design.

## Optional publication of a synthetic supplier receipt

**Permanent disclosure.** Skip this step for any confidential use. It makes a single synthetic transfer amount readable by everyone and may reveal information about the buyer’s credit. The first call granting public access is already irreversible, even if publication of the proof later fails. The web payment flow never calls it.

For an independently verifiable test vector, after `close`, the operator of both disposable test wallets can opt in:

```sh
npm run testnet -- disclose main --broadcast-97 --publish-synthetic-receipt
```

Use `control` to publish the other test receipt separately. The [command](../packages/operator/src/disclose.ts) only accepts these two named fixtures. It rechecks the order, outstanding credit, transfer parties, supplier read and exact test outcome. The registrar can transfer `0.00015` tBNB to the corresponding supplier wallet for gas. That wallet requests public decryption of **only the supplier transfer handle**, then submits the signed result to the wrapper. Anyone can compare the wrapper’s `AmountDisclosed` event with the handle in the original `ConfidentialTransfer`. The statement, claim, order allocation and wallet balance handles are separate.
