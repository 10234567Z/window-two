# Reproducing the checks

Run all commands from the root of [10234567Z/window-two](https://github.com/10234567Z/window-two).
The app, packages and contracts share one npm workspace installation and
[lockfile](../package-lock.json). Use [Node.js 26](../.nvmrc) and bundled npm
(reference: Node.js 26.15.1, npm 12.2.3). Setup downloads dependencies, Forge
fixtures and Chromium. Leave `WEB_LIVE` unset for local checks.

## Source and licenses

```sh
npm ci
node scripts/third-party-notices.mjs
git diff --exit-code -- docs/licenses/THIRD_PARTY_NOTICES.txt
npm test
npm run typecheck
npm run test:contracts -- -vv
```

Regenerating the [notices](../THIRD_PARTY_NOTICES.md) from the locked dependencies
should leave the tracked text unchanged. The web build copies it to the export root.

`npm test` covers workspace and transaction evidence tests. Tests, typechecking,
builds and `npm run verify` invoke the [compiler](../scripts/compile.mjs) automatically.
For direct workspace work, run `npm run compile` first. Solidity 0.8.30
(`73712a01`), Cancun and 200 optimizer runs produce the ABI and bytecode.
Find the standard JSON input, metadata and runtime templates in `.local/contracts/`.

The [Forge tests](../scripts/test-contracts.sh) compile independently with Forge
1.7.1 and checksum-verified forge-std 1.12.0. On Linux x86-64 the script also
downloads and verifies native solc. Elsewhere set `SOLC` to the matching executable.
`-vv` prints HCU measurements from the [cleartext simulation](../contracts/README.md#local-evm-tests).

## Pages export and browser checks

Before building, check that `apps/web/public/film/` contains the actual
`window-two.mp4`, `poster.webp` and `window-two.vtt`. The build needs these files
alongside the [chapter times and media checksums](../apps/web/app/demo/timing.json).
The player starts with English captions. Turn them off in the video controls and
jump to another chapter to check that they stay off. With scripts disabled, the
browser handles track selection. The downloadable MP4 includes the same English
subtitles and eight embedded chapters.

```sh
npm run build:pages
node scripts/check-export.mjs
npx playwright install --with-deps --only-shell chromium
npm run test:web
```

`build:pages` sets `NEXT_PUBLIC_BASE_PATH=/window-two`. The [export checker](../scripts/check-export.mjs)
validates `apps/web/out` for routes, local links and assets, the 404 page, file
sizes, build-machine paths and identical license text. It verifies the media checksums,
MP4 fast start and duration, chapter labels and times, and caption coverage and reading speed.
It also rejects links to `/demo/` from product pages.
The [browser tests](../tests/web/) serve that export at `http://127.0.0.1:4187/window-two/`
and exercise playback, chapter taps, captions, wallet flows with fixtures and axe accessibility
checks. They check native playback without scripts and the download fallback for video or caption
failures. The transcript and supplier transaction explanation stay off the demo page in each case.

The optional [CI workflow](ci.yml) runs these checks on pull requests, pushes
to `main` and manual runs when installed at `.github/workflows/ci.yml`. It has
read-only repository access and does not publish.

## Optional network verification

```sh
npm run verify
npm run smoke -w @window-two/records
node --import tsx packages/records/test/archive.ts
npm run smoke -w @window-two/fhe
npm run smoke -w @window-two/settlement
npm run test:web:live
```

`verify` compares the [evidence](evidence/) with BSC testnet transactions,
receipts and deployed runtimes reconstructed from local Solidity sources.
The records check reads Ethereum and BSC mainnet receipts. The separate
[archive check](archives.md) makes historical `eth_call` requests for balances
before and at each event block and checks CORS for the Pages origin.
The remaining checks use public services for proofs, simulations and browser
verification. They require no funded wallet and broadcast no transactions.
RPC rate limits and unavailable historical state can cause failures.

## Publish from a branch

In **Settings → Pages → Deploy from a branch**, select the publishing branch
(for example, `gh-pages`) and **/(root)**. Replace its site files with the
contents of the tested `apps/web/out/`, keeping `index.html`, `404.html`,
`_next/`, `film/` and `THIRD_PARTY_NOTICES.txt` at the branch root. Include an
empty `.nojekyll` there so Pages serves `_next/` unchanged. GitHub supplies the
`/window-two/` prefix; do not add another directory for it.

After publication, run `npm run test:web:hosted` for the complete Chromium suite
against [the site](https://10234567z.github.io/window-two/). This skips the local
server. Wallet interaction tests still use isolated fixtures. The live checks use
public data, including a second pass over both supplier disclosures with the primary
RPC blocked and all six historical storage reads directed to archive nodes.
