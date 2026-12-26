# Third-party notices

[Copyright notices and license texts](docs/licenses/THIRD_PARTY_NOTICES.txt) for the static site and smart contracts are grouped by component.

| Component                                                                             | License                       |
| ------------------------------------------------------------------------------------- | ----------------------------- |
| Next.js, React, browser utilities, viem, ox and related libraries                     | MIT; BSD-3-Clause for ieee754 |
| Lucide icons, including designs derived from Feather                                  | ISC and MIT                   |
| DM Sans, Newsreader, Space Grotesk and IBM Plex Mono via Fontsource                   | SIL Open Font License 1.1     |
| Zama SDK, FHEVM SDK (including TFHE and TKMS WebAssembly), FHEVM Solidity             | BSD-3-Clause-Clear            |
| Comlink in the Zama SDK and worker, wasm-feature-detect, SWC helpers                  | Apache-2.0                    |
| OpenZeppelin Contracts, the OpenZeppelin-derived `FhevmECDSA.sol` and encrypted-types | MIT                           |

Zama’s BSD-3-Clause-Clear licenses grant no patent rights. Keep the upstream notices and SPDX identifiers when redistributing Solidity sources. Include the linked text file with static exports and contract binaries.

After dependency changes, review the browser bundle and Solidity imports, update the component list in `scripts/third-party-notices.mjs`, then regenerate the text with `node scripts/third-party-notices.mjs`.
