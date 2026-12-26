import { books, type Book } from "./accounts.ts";
import { stages, type Options, type Stage } from "./run.ts";

export const usage = `npm run testnet -- init | status | check BOOK
npm run testnet -- run BOOK STAGE [--broadcast-97] [--allow-zero-payment]
npm run testnet -- disclose main|control --broadcast-97 --publish-synthetic-receipt
BOOK: main, control or concentrated
STAGE: ${stages.join(", ")} (concentrated ends at dispatch)`;

type Command =
  | { command: "init" | "status" }
  | { command: "check"; book: Book }
  | { command: "disclose"; book: "main" | "control"; publish: true }
  | { command: "run"; options: Options };

export function parse(args: string[]): Command {
  const [command, name, stage, ...flags] = args;
  if (args.length === 1 && (command === "init" || command === "status")) return { command };
  if (!Object.hasOwn(books, name)) throw Error(usage);
  const book = name as Book;
  if (command === "check" && args.length === 2) return { command, book };
  if (
    command === "disclose" &&
    (book === "main" || book === "control") &&
    args.length === 4 &&
    stage === "--broadcast-97" &&
    flags[0] === "--publish-synthetic-receipt"
  )
    return { command, book, publish: true };
  if (
    command !== "run" ||
    !stages.includes(stage as Stage) ||
    flags.some((flag) => !["--broadcast-97", "--allow-zero-payment"].includes(flag)) ||
    new Set(flags).size !== flags.length
  )
    throw Error(usage);
  const through = stage as Stage;
  const negativeTest = flags.includes("--allow-zero-payment");
  const broadcast = flags.includes("--broadcast-97");
  if (book === "concentrated" && stages.indexOf(through) > stages.indexOf("dispatch"))
    throw Error(usage);
  const control = book === "control" && stages.indexOf(through) >= stages.indexOf("pay");
  if (negativeTest && (!control || !broadcast)) throw Error(usage);
  if (broadcast && control && !negativeTest)
    throw Error(
      "The control payment deliberately exceeds its balance. Review --allow-zero-payment.",
    );
  return { command, options: { book, through, negativeTest, broadcast } };
}
