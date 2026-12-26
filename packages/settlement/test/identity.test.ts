import test from "node:test";
import assert from "node:assert/strict";
import { encodeDeployData, toHex, zeroAddress, zeroHash, type Address } from "viem";
import { deployment, parseDeployment, roster } from "../src/identity.ts";
import { abi } from "../src/generated/abi.ts";
import { bytecode } from "../src/generated/init.ts";
import { txId, address } from "../src/network.ts";
import { MAX_CASH, validateFunding } from "../src/order.ts";

const account = (i: number): Address => toHex(i, { size: 20 });
const registrar = account(5);
const holders = roster([1, 2, 3, 4].map(account), registrar);
const creation = deployment(holders, registrar);

test("bind order ID to our creation bytecode, roster, sender and token pair", () => {
  assert.deepEqual(parseDeployment(creation, registrar), { holders, registrar });
  assert.throws(() => parseDeployment(creation, account(1)));
  assert.throws(() => parseDeployment(`0x00${creation.slice(4)}`, registrar));
  assert.throws(() => parseDeployment(`${creation}00`, registrar));
  const custom = encodeDeployData({ abi, bytecode, args: [holders, registrar, account(8)] });
  assert.throws(() => parseDeployment(custom, registrar));
});

test("reject zero, duplicate, malformed and mixed-case invalid addresses", () => {
  assert.throws(() => roster([...holders.slice(1), registrar], registrar));
  assert.throws(() => roster([holders[0], ...holders.slice(0, 3)], registrar));
  assert.throws(() => roster([zeroAddress, ...holders.slice(1)], registrar));
  assert.throws(() => roster(holders.slice(0, 3), registrar));
  assert.throws(() => address("0xbD875FbC6048461f703691793049Da082CeF9e78"));
  assert.equal(address(` ${holders[0]} `), holders[0]);
  assert.throws(() => txId(holders[0]));
  assert.throws(() => txId(zeroHash));
  assert.equal(txId(` ${toHex(17, { size: 32 })} `), toHex(17, { size: 32 }));
});

test("an interim sale must leave room for a funded final installment", () => {
  const data = { phase: "Pending", pending: 100n, cash: MAX_CASH - 3n } as const;
  validateFunding(data, 100n, 3n);
  validateFunding(data, 99n, 2n);
  for (const [sold, cash] of [
    [101n, 1n],
    [0n, 1n],
    [1n, 0n],
    [99n, 3n],
    [1n, 4n],
  ]) {
    assert.throws(() => validateFunding(data, sold, cash));
  }
  assert.throws(() => validateFunding({ ...data, phase: "Funded" }, 1n, 1n));
});
