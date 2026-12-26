import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { keccak256, padHex, toHex, type Address, type Hex, type PublicClient } from "viem";
import { USDC, WRAPPER } from "@window-two/settlement/token";
import type { Snapshot } from "@window-two/settlement";

type Template = { object: string; fields: Record<string, number[]> };

export function runtime(template: Template, values: Record<string, Address | bigint>): Hex {
  const bytes = Buffer.from(template.object, "hex");
  assert.equal(bytes.toString("hex"), template.object);
  assert.deepEqual(Object.keys(values).sort(), Object.keys(template.fields).sort());
  const written = new Set<number>();
  for (const [name, offsets] of Object.entries(template.fields)) {
    const value = values[name];
    const hex = typeof value === "bigint" ? toHex(value, { size: 32 }) : padHex(value);
    const word = Buffer.from(hex.slice(2), "hex");
    assert.equal(word.length, 32);
    assert(offsets.length > 0);
    for (const start of offsets) {
      assert(Number.isSafeInteger(start) && start >= 0 && start + 32 <= bytes.length);
      for (let i = start; i < start + 32; i++) {
        assert(!written.has(i) && bytes[i] === 0, "Expected a distinct, zeroed immutable slot.");
        written.add(i);
      }
      bytes.set(word, start);
    }
  }
  return `0x${bytes.toString("hex")}`;
}

export async function verifyRuntimes(client: PublicClient, data: Snapshot) {
  const file = new URL("../../.local/contracts/runtime.json", import.meta.url);
  const templates = JSON.parse(await readFile(file, "utf8")) as Record<
    "controller" | "fund",
    Template
  >;
  const {
    order: { controller, registrar, created },
    fund,
    blockNumber,
  } = data;
  const expected = {
    controller: runtime(templates.controller, {
      registrar,
      wrapper: WRAPPER,
      asset: USDC,
      mockFund: fund,
      deadline: created + 86_400n,
    }),
    fund: runtime(templates.fund, { controller, asset: USDC }),
  };
  for (const [name, address] of [
    ["controller", controller],
    ["fund", fund],
  ] as const) {
    const code = await client.getCode({ address, blockNumber });
    assert(
      code && code.toLowerCase() === expected[name],
      `Runtime mismatch for ${name} ${address}`,
    );
  }
  return { controller: keccak256(expected.controller), fund: keccak256(expected.fund) };
}
