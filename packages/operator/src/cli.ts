import { network } from "@window-two/settlement/network";
import { initialize, Participants } from "./accounts.ts";
import { lock } from "./journal.ts";
import { parse } from "./options.ts";
import { reconcile, checkAccess } from "./reconcile.ts";
import { run, status } from "./run.ts";
import { discloseTestReceipt } from "./disclose.ts";

async function main() {
  process.umask(0o077);
  const action = parse(process.argv.slice(2));
  if (action.command === "init") {
    console.log(`Test-only registrar: ${initialize()}\nFund only with BSC testnet tBNB (97).`);
    return;
  }
  const people = new Participants(network());
  const release =
    action.command === "disclose" || (action.command === "run" && action.options.broadcast)
      ? lock()
      : undefined;
  try {
    if (action.command === "status") await status(people);
    if (action.command === "run") await run(people, action.options);
    if (action.command === "disclose")
      await discloseTestReceipt(people, action.book, action.publish);
    if (action.command === "check") {
      const { data } = await reconcile(people, action.book);
      await checkAccess(people, action.book, data);
    }
  } finally {
    people.close();
    release?.();
  }
}

try {
  await main();
} catch (e) {
  // Never print a raw RPC request, signed payload, permit, wallet object or full stack.
  const reason = e instanceof Error ? e.message : "Unrecognized testnet error";
  console.error(
    reason
      .split("\n\n")[0]
      .replace(/0x[0-9a-f]{65,}/gi, "[data]")
      .slice(0, 460),
  );
  process.exitCode = 1;
}
