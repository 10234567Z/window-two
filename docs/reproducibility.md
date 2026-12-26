# Reproducing the checks

From the repository root, use Node.js 26 ([`.nvmrc`](../.nvmrc)) and its bundled npm.
The local reference versions are Node.js 26.15.1 and npm 12.2.3. The
[optional workflow](ci.yml) follows the Node.js 26 release line;
`npm ci` installs the dependencies in the [lockfile](../package-lock.json).

```sh
npm ci
npm test
npm run typecheck
npm run test:contracts -- -vv
npm run build:pages
npx playwright install --with-deps --only-shell chromium
npm run test:web
```

The root `npm test`, `npm run typecheck`, `npm run build` and `npm run testnet`
commands run the [compiler script](../scripts/compile.mjs) automatically. Run
`npm run compile` before working directly in a TypeScript workspace. Forge compiles
independently. Browser tests need a current `npm run build:pages` export.

The compiler generates the ABI and deployment bytecode with Solidity 0.8.30
(`73712a01`), Cancun and 200 optimizer runs. The standard JSON input and metadata
are in `.local/contracts/`.

The [Forge script](../scripts/test-contracts.sh) uses npm's Forge 1.7.1 and
downloads checksum-verified forge-std 1.12.0 and, on Linux x86-64, native solc.
On other platforms set `SOLC` to a matching 0.8.30 executable. `-vv` prints
transaction and depth HCU measurements from the [local cleartext simulation](../contracts/README.md#local-evm-tests).

npm 12 can report blocked postinstall scripts for Forge and esbuild. On Linux
x86-64 the platform binaries in the lockfile work without enabling those scripts.
To check the shipped third-party notices, run `node scripts/third-party-notices.mjs`
and `git diff --exit-code -- docs/licenses/THIRD_PARTY_NOTICES.txt` after installation.

Setup needs internet access. The [browser suite](../tests/web/) serves
`apps/web/out` at `http://127.0.0.1:4187/window-two/` and includes axe checks.
Leave `WEB_LIVE` unset. The checks use no wallet keys, live RPCs or paid services.

## Network checks

`npm run test:web:live` verifies historical receipts and runs a proof check in Chromium. The BSC node discards simulated writes. The tests do not need a funded account. The corresponding CLI checks are `npm run smoke -w @window-two/records`, `npm run smoke -w @window-two/fhe` and `npm run smoke -w @window-two/settlement`. For persistent testnet transactions, see the [operator guide](testnet.md).

## GitHub Pages

The project uses a static export under `/window-two/`. A release branch can serve the contents of `apps/web/out` with a `.nojekyll` file. Set the Pages source to that branch’s root.

### Optional Actions deployment

For a fork using Actions, put [ci.yml](ci.yml) at `.github/workflows/ci.yml` and commit it with workflow permissions. Use the project name `window-two` or change the path in `package.json`, `playwright.config.ts` and `tests/web/serve.mjs` together.

Select **Settings → Pages → Source → GitHub Actions** before publishing.
Pull requests and ordinary pushes with Pages disabled run checks only.
When Pages is enabled, a successful push to `main` publishes the tested export
at `/window-two/`. To request the first deployment manually, choose
**Actions → CI and Pages → Run workflow** on `main` after configuring Pages.
Manual runs on `main` attempt deployment even if GitHub hasn't reported Pages
as enabled yet.
