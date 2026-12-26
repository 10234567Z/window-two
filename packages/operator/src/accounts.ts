import { lstatSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createWalletClient, http, type Address, type PublicClient } from "viem";
import { generatePrivateKey, privateKeyToAccount, type PrivateKeyAccount } from "viem/accounts";
import { bscTestnet } from "viem/chains";
import { createSession, type FheSession } from "@window-two/fhe/node";
import { roster } from "@window-two/settlement";
import { RPCS } from "@window-two/settlement/network";
import type { Sender } from "@window-two/settlement/transactions";

export const books = {
  main: { holders: ["a", "b", "c", "d"], supplier: "supplier" },
  control: { holders: ["a2", "b2", "c2", "d2"], supplier: "supplier2" },
  concentrated: { holders: ["a3", "b3", "c3", "d3"] },
} as const;
export type Book = keyof typeof books;
export type Holder = (typeof books)[Book]["holders"][number];
export type Role = "issuer" | Holder | "supplier" | "supplier2" | "auditor";
const roles: Role[] = [
  "issuer",
  ...books.main.holders,
  "supplier",
  "auditor",
  ...books.control.holders,
  "supplier2",
  ...books.concentrated.holders,
];
export const directory = join(homedir(), ".local", "share", "window-two");
const filename = "testnet-97.json";

export function checkPermissions(path: string, folder = false) {
  const info = lstatSync(path);
  if (
    (folder ? !info.isDirectory() : !info.isFile() || info.nlink !== 1) ||
    info.uid !== process.getuid?.() ||
    (info.mode & 0o077) !== 0
  )
    throw Error("Use an owner-only directory (0700) and regular files (0600).");
}

export function initialize(root = directory) {
  mkdirSync(root, { recursive: true, mode: 0o700 });
  checkPermissions(root, true);
  const generated = Object.fromEntries(roles.map((role) => [role, generatePrivateKey()]));
  writeFileSync(join(root, filename), JSON.stringify(generated), {
    flag: "wx",
    mode: 0o600,
    flush: true,
  });
  return privateKeyToAccount(generated.issuer).address;
}

/** Dedicated throwaway identities. Never import an existing wallet or accept a key on argv. */
export function loadAccounts(root = directory): Map<Role, PrivateKeyAccount> {
  checkPermissions(root, true);
  const file = join(root, filename);
  checkPermissions(file);
  try {
    const raw = JSON.parse(readFileSync(file, "utf8"));
    const result = new Map<Role, PrivateKeyAccount>();
    for (const role of roles) result.set(role, privateKeyToAccount(raw[role]));
    if (new Set([...result.values()].map((a) => a.address)).size !== roles.length) throw Error();
    return result;
  } catch {
    throw Error("The test wallet file is incomplete or includes duplicate roles.");
  }
}

export class Participants {
  private readonly sessions = new Map<Role, FheSession>();
  constructor(
    readonly client: PublicClient,
    private readonly accounts = loadAccounts(),
  ) {}

  address(role: Role): Address {
    return this.accounts.get(role)!.address;
  }

  roster(book: Book) {
    return roster(
      books[book].holders.map((who) => this.address(who)),
      this.address("issuer"),
    );
  }

  sender(role: Role): Sender {
    const account = this.accounts.get(role)!;
    const wallet = createWalletClient({
      account,
      chain: bscTestnet,
      transport: http(RPCS[0], { retryCount: 0 }),
    });
    return { wallet, client: this.client, from: account.address };
  }

  async session(role: Role) {
    const active = this.sessions.get(role);
    if (active) return active;
    // Each session owns WASM and private transport keys. Limit concurrent memory.
    if (this.sessions.size >= 2) {
      const first = this.sessions.keys().next().value!;
      this.sessions.get(first)!.destroy();
      this.sessions.delete(first);
    }
    const session = await createSession(this.client, this.sender(role).wallet);
    this.sessions.set(role, session);
    return session;
  }

  close() {
    for (const session of this.sessions.values()) session.destroy();
    this.sessions.clear();
  }
}
