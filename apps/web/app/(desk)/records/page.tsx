import type { Metadata } from "next";
import { PageTitle } from "@/components/ui";
import { Records } from "./Records";

export const metadata: Metadata = { title: "Fund records" };

export default function RecordsPage() {
  return (
    <>
      <PageTitle section="Public records · Read only" title="How funds pay in parts">
        When you sell fund shares, some cash can become available before the rest. You can check
        these historical JAAA records on mainnet without a wallet. Window Two didn’t handle these
        transactions and has no partnership with the fund.
      </PageTitle>
      <Records />
    </>
  );
}
