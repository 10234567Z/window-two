import assert from "node:assert/strict";
import test from "node:test";
import { padHex, toHex, zeroAddress } from "viem";
import { runtime } from "./runtime.ts";

test("runtime fills every immutable with the constructor value", () => {
  const address = "0x1234567890123456789012345678901234567890";
  const word = padHex(address).slice(2);
  const deadline = toHex(25, { size: 32 }).slice(2);
  const code = runtime(
    {
      object: `ab${"00".repeat(32)}cd${"00".repeat(64)}ef`,
      fields: { registrar: [1, 66], deadline: [34] },
    },
    { registrar: address, deadline: 25n },
  );
  assert.equal(code, `0xab${word}cd${deadline}${word}ef`);
});

test("runtime requires all fields, in-bounds non-overlapping slots and unchanged instructions", () => {
  const object = `ff${"00".repeat(64)}`;
  for (const offsets of [[], [-1], [34], [1, 32], [0]]) {
    assert.throws(() => runtime({ object, fields: { asset: offsets } }, { asset: zeroAddress }));
  }
  assert.throws(() => runtime({ object, fields: { asset: [1] } }, { registrar: zeroAddress }));
});
