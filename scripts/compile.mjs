import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve, relative, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import solc from "solc";
import { keccak256 } from "viem";

const root = fileURLToPath(new URL("../", import.meta.url));
const entry = "contracts/WindowTwo.sol";
const name = "WindowTwo";
const read = (p) => readFileSync(resolve(root, p), "utf8");
const version = solc.version();
if (!version.startsWith("0.8.30+commit.73712a01.")) throw Error("Unexpected Solidity compiler");

// Keep a standalone standard JSON input for reproducing and verifying the deployment.
const sources = { [entry]: { content: read(entry) } };
const input = {
  language: "Solidity",
  sources,
  settings: {
    evmVersion: "cancun",
    optimizer: { enabled: true, runs: 200 },
    outputSelection: {
      "*": {
        "": ["ast"],
        "*": [
          "abi",
          "metadata",
          "evm.bytecode.object",
          "evm.deployedBytecode.object",
          "evm.deployedBytecode.immutableReferences",
        ],
      },
    },
  },
};

const out = JSON.parse(
  solc.compile(JSON.stringify(input), {
    import(source) {
      if (
        source.split("/").some((part) => part === ".." || part === "") ||
        !/^(contracts|@fhevm|@openzeppelin|encrypted-types)\//.test(source)
      )
        return { error: "Unsupported import" };
      const file = source.startsWith("contracts/") ? source : `node_modules/${source}`;
      const content = read(file);
      sources[source] = { content };
      return { contents: content };
    },
  }),
);
for (const error of out.errors ?? []) console.error(error.formattedMessage);
if (out.errors?.some((e) => e.severity === "error")) process.exit(1);
const compiled = out.contracts[entry][name];
const { bytecode, deployedBytecode } = compiled.evm;
const size = deployedBytecode.object.length / 2;
if (size > 24_576 || bytecode.object.length / 2 + 32 * 6 > 49_152)
  throw Error("Contract exceeds the EVM size limit");

function emit(path, contents) {
  const target = resolve(root, path);
  mkdirSync(dirname(target), { recursive: true });
  try {
    if (read(relative(root, target)) === contents) return;
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  writeFileSync(target, contents);
}
const generated = "packages/settlement/src/generated";
// The runtime contains constructor-specific constants. Index compiler offsets by
// declaration name so the public verifier can fill every word independently.
function template(name) {
  const path = `contracts/${name}.sol`;
  const { object, immutableReferences } = out.contracts[path][name].evm.deployedBytecode;
  const declarations = out.sources[path].ast.nodes.find(
    (node) => node.nodeType === "ContractDefinition" && node.name === name,
  ).nodes;
  const fields = Object.entries(immutableReferences).map(([id, locations]) => {
    const declaration = declarations.find(
      (n) => n.mutability === "immutable" && n.id === Number(id),
    );
    if (!declaration || !locations.length || locations.some((loc) => loc.length !== 32))
      throw Error(`Unknown immutable reference in ${name}`);
    return [declaration.name, locations.map(({ start }) => start)];
  });
  return { object, fields: Object.fromEntries(fields) };
}
emit(
  ".local/contracts/runtime.json",
  JSON.stringify({ controller: template("WindowTwo"), fund: template("MockFund") }),
);
emit(`${generated}/abi.ts`, `export const abi = ${JSON.stringify(compiled.abi)} as const;\n`);
emit(`${generated}/init.ts`, `export const bytecode = "0x${bytecode.object}" as const;\n`);
emit(".local/contracts/standard.json", JSON.stringify(input));
emit(".local/contracts/metadata.json", compiled.metadata);
console.log(`${name} · ${size} bytes runtime · init ${keccak256(`0x${bytecode.object}`)}`);
