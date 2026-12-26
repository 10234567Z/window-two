# Window Two contracts

Deploy `WindowTwo.sol:WindowTwo` once per order with `(address[4] holders, address registrar, address wrapper)`. Use Solidity 0.8.30, Cancun, optimizer 200 runs. On chain 97 the controller requires [Zama's BSC testnet pair](https://docs.zama.org/protocol/addresses/testnet/apps): cUSDCMock `0xbD875FBC6048461f703691793049Da082CeF9e78` over USDCMock `0xF468c93b4F9c5Fc72698d0674B7C5c61ceD124DC`. The only other accepted chain is local 31337.

## Reading an order

`IWindowTwo.sol` lists the calls, events and getter fields. All amounts have six decimals. `holders(0..3)` fixes rounding order. The registrar must be separate from all four holders. The constructor creates `mockFund()`, a dedicated ledger with 3,200,000 nontransferable shares, 800,000 per slot. There is one order per controller; no request ID or external vault is needed.

1. Each holder calls `reserve` once with a `uint64` input encrypted for this controller and sender, including the proof even for zero. The actual reservation is capped at inventory. `statement(holder)` starts here. A null handle means the field is absent.
2. Anyone can `seal` after all four reservations. For total `T` and the two largest reservations `L,S`, `release()` opens to `T` only if `1,000 ≤ T ≤ 900,000` shares and `5 × (T − L − S) ≥ L`. Otherwise it opens to zero. This [concentration screen](https://www.bls.gov/osmr/research-papers/2004/pdf/st040100.pdf) cannot establish independent ownership or prevent inference from other information. Submission, timing and the release are public.
3. Anyone can `dispatch(total, decryptionProof)` for that handle before `deadline()` (24 hours from deployment). Zero voids the order. From the deadline onward, anyone can `expire()` an undispatched order. Both routes restore free balances once. The historical `reserved` field stays intact. Public decryption permission survives expiry.
4. The registrar approves USDCMock to the controller and calls `fund(sharesSold, cash)`. The controller measures the new payment into the fund, collects it and wraps it at rate one. `pendingShares` immediately reflects the sale. `fills(i)` starts at 1 and includes the **pre-sale** shares, measured cash, timestamps and encrypted mint receipt. `collectedCash` is lifetime gross, capped at 1,000,000; a partial fill must leave at least one cash atom for completion.
5. Anyone can call `allocateShares()` then `allocateCash()`, in separate transactions, before the next fill. Each `allocation(i, holder)` records sold, remaining and cash. For each pre-sale remaining prefix `P`, the cumulative sale is `floor(P × sold / beforeShares)` and cumulative cash is `floor(cumulativeSale × cash / sold)`. Successive differences conserve both amounts. Later slots can benefit from rounding. The manager sets the installment terms; there is no price oracle or guarantee of another fill.
6. A holder may `claim()` after the first cash allocation, including during later fills and after settlement. `credit` is unpaid cash; `received` accumulates actual transfers. `Claimed` includes zero transfers. Verify the token's matching `ConfidentialTransfer` and decrypt its amount with the wrapper as decryption contract. For statements and allocation rows use the controller as decryption contract. The holder and registrar can read that holder's records. Those permissions persist.

The backing check assumes the [reviewed proxy implementation's](https://sourcify.dev/server/v2/contract/97/0xc2200ccdB8900A7678F0223528536332c2496795?fields=abi,sources) mint semantics: at rate one, a measured backing increase within the supply limit mints that amount. The controller checks both sides of each movement, supply headroom and the presence of a mint handle. The registrar can decrypt `fills(i).wrapped` for reconciliation. The contract cannot inspect encrypted mint plaintext synchronously. Proxy upgrades, token restrictions and observer permissions remain trust dependencies.

## Local EVM tests

`test/` uses Zama's `@fhevm/forge` **cleartext simulation**, including input and public proof verification, ACL and HCU limits. `LocalCash` is a test token with injectable failures. These tests do not run the BSC wrapper, a real coprocessor or a remote KMS.

After the workspace's `npm ci`, use Forge 1.7.1 and native solc 0.8.30. Install the two test libraries once outside the source tree. From `contracts/` on Linux:

```sh
lab="$(cd .. && pwd)/.local/contract-tests"
mkdir -p "$lab"
npm install --prefix "$lab" --ignore-scripts @fhevm/forge@0.14.2
curl -fsSL https://codeload.github.com/foundry-rs/forge-std/tar.gz/refs/tags/v1.12.0 -o "$lab/forge-std.tar.gz"
echo "dbb032f958ad2b0e34b16dea1d7f827a4f9a6ce795070f7b3e9eae850032edb2  $lab/forge-std.tar.gz" | sha256sum -c - && tar -xzf "$lab/forge-std.tar.gz" -C "$lab"
```

Repeat offline with a local compiler:

```sh
lab="$(cd .. && pwd)/.local/contract-tests"
FOUNDRY_ALLOW_PATHS="[$lab]" forge test --root . --offline --use "$(command -v solc)" \
  -R "@fhevm/forge/=$lab/node_modules/@fhevm/forge/src/" \
  -R "forge-std/=$lab/forge-std-1.12.0/src/" -vv
```

`foundry.toml` sets `isolate = true` so transient permissions and dependency depth expire between transactions. Append `--match-test testMain --gas-report` for local gas and HCU readings. Neither measure predicts live transaction fees.
