import { formatUnits6 } from "@window-two/ledger";

const stamp = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  timeZone: "UTC",
  hourCycle: "h23",
});
export function utc(time: bigint | string) {
  return `${stamp.format(new Date(typeof time === "bigint" ? Number(time) * 1_000 : time))} UTC`;
}
export function compact(value: bigint) {
  return formatUnits6(value)
    .replace(/(\.\d*?)0+$/, "$1")
    .replace(/\.$/, "");
}
export const integer = new Intl.NumberFormat("en-US");

/** Never display raw RPC payloads, signatures or other sensitive diagnostics. */
export function message(error: unknown, fallback = "Couldn’t finish this request. Please retry.") {
  if (!error || typeof error !== "object") return fallback;
  const text = String("message" in error ? error.message : "");
  const code = "code" in error ? error.code : null;
  if (code === 4001 || /user (rejected|denied|cancelled)|UserRejectedRequest/i.test(text))
    return "Request canceled in your wallet.";
  if (
    /NotEntitled|not entitled|not (a|an)uthorized|permission denied|no permission|not allowed to decrypt/i.test(
      text,
    )
  )
    return "This account doesn’t have permission to open that amount.";
  if (/Expected an unsigned decimal/.test(text))
    return "Enter a positive decimal or zero, with up to six places after the decimal point.";
  if (/transaction.+could not be found|TransactionReceiptNotFound/i.test(text))
    return "No confirmed BSC testnet receipt yet. Check the hash and retry the read.";
  if (/insufficient funds for (gas|intrinsic)|insufficient balance for gas/i.test(text))
    return "This wallet needs more tBNB to cover gas.";
  if (/exceeds the allowance|CONTRACT_FUNCTION_REVERTED|execution reverted/i.test(text))
    return "The chain rejected the call. Refresh the order and check your wallet and allowance.";
  if (
    error instanceof Error &&
    error.constructor === Error &&
    text.length <= 140 &&
    !/[\n{}]|https?:|0x[\da-f]{10,}|failed to fetch|networkerror|JSON|Cannot read/i.test(text)
  )
    return text;
  return fallback;
}
