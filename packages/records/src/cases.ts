import type { Hex } from "viem";

/** One transaction's vault totals. Shares: 6 decimals. USDC: 6; BSC USDT: 18. */
export type FundEvent = Readonly<{
  hash: Hex;
  chainId: 1 | 56;
  block: bigint;
  utc: string;
  kind: "request" | "claimable" | "withdraw";
  shares: bigint;
  cash?: bigint;
}>;

// Keep the exact log commitments separate from the public event fields.
const pins = new Map<Hex, Hex>();
function entry(event: FundEvent, digest: Hex): FundEvent {
  pins.set(event.hash, digest);
  return Object.freeze(event);
}

// JAAA / USDC. Sum RedeemClaimable at the vault, including its own rounding.
const weekend = Object.freeze([
  entry(
    {
      hash: "0x096c01cb4b5d07dff5d8ac111f6be1f1b1a7efbcef55f0624e5a488fef0f3a84",
      chainId: 1,
      block: 26_301_900n,
      utc: "2026-10-30T00:11:23Z",
      kind: "request",
      shares: 480_000_000_000n,
    },
    "0x773888e4e1ad23b6210a8975313a4dc350cb85df3f864cd7f1c9eeb16ddc4598",
  ),
  entry(
    {
      hash: "0xb9eee21359b1700eb709487dfc2f370610610825694e450efd811b79ca5f770f",
      chainId: 1,
      block: 26_303_088n,
      utc: "2026-10-30T04:10:11Z",
      kind: "request",
      shares: 3_325_000_000_000n,
    },
    "0xc3bc1694114e30dfe77b1c4367fa9de3d91c1bf56c80a1521faa3ed289397871",
  ),
  entry(
    {
      hash: "0xdd51d59389f4d445d5cdda5767729e4f8e50c825eff8b1350725e332a1980d59",
      chainId: 1,
      block: 26_306_373n,
      utc: "2026-10-30T15:09:11Z",
      kind: "claimable",
      shares: 480_000_000_001n,
      cash: 506_124_695_250n,
    },
    "0x482a12491f1ebf029eeb5582521b377808cd71164e89bef1f3e5ae153754479b",
  ),
  entry(
    {
      hash: "0x527c9be9a4dd2a71a165e8a2fe32027f454ebf7ff0662a8af1837edb7c067db0",
      chainId: 1,
      block: 26_309_810n,
      utc: "2026-10-31T02:38:59Z",
      kind: "withdraw",
      shares: 419_449_094_609n,
      cash: 442_278_164_702n,
    },
    "0x6f240beb4f1b85307122c03f77f89d4b25a73e82083e45bd0df2acc85737c553",
  ),
  entry(
    {
      hash: "0x0f75791b70cefc691a98e8687604fc9cd54760aff91a289d82389ead19c1157e",
      chainId: 1,
      block: 26_326_458n,
      utc: "2026-11-02T10:20:23Z",
      kind: "withdraw",
      shares: 60_551_905_389n,
      cash: 63_847_530_543n,
    },
    "0x62757ef9def1fe436c6746b6072feea966110d883d3f2ae2a7282119e9815818",
  ),
  entry(
    {
      hash: "0x4ea4d23615ad89fd427ac8e5a64bdbfc2829c4f8fcdceec29dd4e79899b8e96f",
      chainId: 1,
      block: 26_328_176n,
      utc: "2026-11-02T16:05:23Z",
      kind: "claimable",
      shares: 3_324_999_999_999n,
      cash: 3_507_797_347_068n,
    },
    "0x53c6c9480ff31e3e0a8820405d72c743bc3f47f9e7401a6f4c84bc5918bbbe80",
  ),
]);

// JAAA / USDT. Two local entitlements followed by a single withdrawal.
const combined = Object.freeze([
  entry(
    {
      hash: "0xb9211b62cc203621e4c3841731457d29884a8b59b6021aca21b6869aee48a4cd",
      chainId: 56,
      block: 93_729_747n,
      utc: "2026-04-21T00:05:14Z",
      kind: "request",
      shares: 132_402_986n,
    },
    "0x1f0e08049d2190472e8de633ac13306ece28c5dc049af1934eab8c333568ad61",
  ),
  entry(
    {
      hash: "0x503caaa2aefd9910278f1b903d15828fd32ae36fb37bd66525e4990349ea5309",
      chainId: 56,
      block: 93_864_294n,
      utc: "2026-04-21T16:55:48Z",
      kind: "claimable",
      shares: 132_402_986n,
      cash: 136_462_421_364_318_621_493n,
    },
    "0xca6677167ff288eb06691a46cc948442876a5d287919ed5e16d4685d7bd5fb91",
  ),
  entry(
    {
      hash: "0xae4bc3436e9f334e3307ade5644c058ddfcc370354f14b12d57f6e8f99cc87f8",
      chainId: 56,
      block: 95_071_671n,
      utc: "2026-04-28T00:05:14Z",
      kind: "request",
      shares: 17_354_983n,
    },
    "0xb36bc7aee2c6028cd2ff1f985af1d8046df98c5bd87008bb0e4951298da9be8c",
  ),
  entry(
    {
      hash: "0xeef08594cb6a66a70f015c7240b908773373cf294c25be39a7eed7ec73664b86",
      chainId: 56,
      block: 95_226_681n,
      utc: "2026-04-28T19:29:12Z",
      kind: "claimable",
      shares: 17_354_983n,
      cash: 17_906_508_184_965_644_092n,
    },
    "0x13a8fc6806bdcfb27db53015a0562fa99cb1eebd5bf60c7edb36fc9ccff7fcc4",
  ),
  entry(
    {
      hash: "0x0bad91af6eefb1071d7a2d43703db83bf0ac66fa34eec6a0ed20aaa333e7742c",
      chainId: 56,
      block: 95_262_907n,
      utc: "2026-04-29T00:01:14Z",
      kind: "withdraw",
      shares: 149_757_969n,
      cash: 154_368_929_549_284_265_501n,
    },
    "0x5b61a5ba21e6b6834c3af3d4556e7c49f1d31cdfd68a58ef2f95f696889773be",
  ),
]);

export const records = Object.freeze({ weekend, combined });

export function expected(input: FundEvent) {
  const event = [...weekend, ...combined].find((e) => e.hash === input.hash);
  if (
    !event ||
    event.chainId !== input.chainId ||
    event.block !== input.block ||
    event.utc !== input.utc ||
    event.kind !== input.kind ||
    event.shares !== input.shares ||
    event.cash !== input.cash
  ) {
    throw new Error("Unknown or altered fund record");
  }
  return { event, digest: pins.get(event.hash) };
}
