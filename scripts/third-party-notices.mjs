import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";

// Curated browser and Solidity inputs. npm's dependency tree also includes
// server-only packages and omits dependencies embedded in prebuilt bundles.
const root = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(`node_modules/${path}`, root), "utf8").trim();
const license = (name) => read(`${name}/LICENSE`);
function label(path) {
  const { name, version } = JSON.parse(read(`${path}/package.json`));
  return `${name} ${version}`;
}
const sections = ["Window Two — Third-party notices"];
function section(title, text) {
  sections.push(`${title}\n${"=".repeat(title.length)}\n\n${text}`);
}

const fhevm = ["@fhevm/sdk", "@fhevm/solidity"];
// These packages contain bundled components with separate version numbers.
assert.equal(label("@fhevm/sdk"), "@fhevm/sdk 0.13.9", "Review TFHE and TKMS payloads");
assert.equal(label("@zama-fhe/sdk"), "@zama-fhe/sdk 3.10.0", "Review Comlink and worker");
assert.equal(label("next"), "next 16.5.3", "Review Next.js polyfills and compiled dependencies");
assert.equal(license(fhevm[0]), license(fhevm[1]));
section(
  fhevm.map(label).join(", "),
  `Includes TFHE 1.5.3 and 1.6.2, TKMS 0.13.10 and 0.13.20-0 (WebAssembly).\n\n${license(fhevm[0])}`,
);
section(label("@zama-fhe/sdk"), license("@zama-fhe/sdk"));
section(label("lucide-react"), license("lucide-react"));

// Share terms only when differences are limited to formatting.
const normalize = (text) => text.replace(/[\s"'“”]/g, "");
function commonTerms(text, start, reference) {
  assert.ok(text.includes(start));
  const terms = text.slice(text.indexOf(start));
  if (reference) assert.equal(normalize(terms), normalize(reference));
  return terms;
}
const fonts = [
  "@fontsource-variable/dm-sans",
  "@fontsource-variable/newsreader",
  "@fontsource-variable/space-grotesk",
  "@fontsource/ibm-plex-mono",
];
const ofl = commonTerms(license(fonts[0]), "SIL OPEN FONT LICENSE");
const fontCredits = fonts.map((name) => {
  const text = license(name);
  commonTerms(text, "SIL OPEN FONT LICENSE", ofl);
  return `${label(name)}\n${text.split("\n")[0]}`;
});
section("Fonts", [...fontCredits, ofl].join("\n\n"));

const next = "next/dist/compiled";
const mit = commonTerms(read("next/license.md"), "Permission is hereby granted");
const credits = [];
function credit(name, text) {
  commonTerms(text, "Permission is hereby granted", mit);
  const lines = text.match(/^Copyright .+$/gm);
  assert.ok(lines, name);
  credits.push(`${name}\n${lines.join("\n")}`);
}
credit(label("next"), read("next/license.md"));
for (const name of [
  "react",
  "react-dom",
  "scheduler",
  "viem",
  "ox",
  "abitype",
  "isows",
  "zod",
  "@noble/curves",
  "@noble/hashes",
  "@noble/post-quantum",
  "@scure/base",
  "@scure/bip32",
  "@scure/bip39",
]) {
  credit(label(name), license(name));
}
for (const name of ["viem", "ox"]) {
  for (const dependency of ["@noble/curves", "@noble/hashes"]) {
    const nested = `${name}/node_modules/${dependency}`;
    credit(`${label(nested)} (via ${name})`, license(nested));
  }
}
for (const name of [
  "react",
  "react-dom",
  "react-server-dom-webpack",
  "scheduler",
  "buffer",
  "path-to-regexp",
  "process",
  "mini-css-extract-plugin",
]) {
  credit(`${name} (Next.js)`, license(`${next}/${name}`));
}
credits.push("core-js 3.38.1 (Next.js polyfills)\n© 2014-2024 Denis Pushkarev (zloirock.ru)");
credits.push("base64-js (buffer)\nCopyright (c) 2014 Jameson Little");
credit(label("encrypted-types"), read("encrypted-types/LICENCE"));
// OpenZeppelin's npm archive declares MIT but omits its repository LICENSE.
const oz = JSON.parse(read("@openzeppelin/contracts/package.json"));
assert.equal(oz.license, "MIT");
assert.equal(oz.version, "5.6.1", "Review OpenZeppelin's versioned copyright notice");
credits.push(
  `${label(oz.name)} and FhevmECDSA.sol (adapted from OpenZeppelin ECDSA.sol)\nCopyright (c) 2016-2026 Zeppelin Group Ltd\n${oz.author}\nhttps://github.com/OpenZeppelin/openzeppelin-contracts/blob/v${oz.version}/LICENSE`,
);
section("MIT License", [...credits, mit].join("\n\n"));

// Next's compiled buffer identifies ieee754 but omits the full BSD text.
// Use the copy in the installed Prettier third-party notice collection.
const ieee = read("prettier/THIRD-PARTY-NOTICES.md")
  .split("## ieee754@")[1]
  .split("\n---")[0]
  .split("\n")
  .filter((line) => line.startsWith(">"))
  .slice(1)
  .map((line) => line.replace(/^> ?/, ""))
  .join("\n");
assert.ok(ieee.startsWith("Copyright 2008 Fair Oaks Labs") && ieee.endsWith("SUCH DAMAGE."));
section(
  "ieee754 (buffer) — BSD-3-Clause",
  `Feross Aboukhadijeh <https://feross.org/opensource>\n\n${ieee}`,
);

const apache = license("wasm-feature-detect");
const swc = license("@swc/helpers");
assert.equal(normalize(apache.split("APPENDIX:")[0]), normalize(swc.split("APPENDIX:")[0]));
section(
  "Apache-2.0",
  [
    "Comlink 4.4.2 (Zama SDK and encryption worker)\nCopyright 2019 Google LLC",
    `${label("@swc/helpers")}\nCopyright 2024 SWC contributors.`,
    `${label("wasm-feature-detect")}\nCopyright 2017 Google Inc.`,
    apache,
  ].join("\n\n"),
);

const directory = new URL("docs/licenses/", root);
mkdirSync(directory, { recursive: true });
const notices = sections.join("\n\n\n").replace(/[ \t]+$/gm, "") + "\n";
writeFileSync(new URL("THIRD_PARTY_NOTICES.txt", directory), notices);
