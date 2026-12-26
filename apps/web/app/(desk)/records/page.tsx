import type { Metadata } from "next";
import { PageTitle } from "@/components/ui";
import { Records } from "./Records";

export const metadata: Metadata = { title: "Fund records" };

export default function RecordsPage() {
  return (
    <>
      <PageTitle section="Public records · Read only" title="Follow the money">
        Inspect two historical JAAA redemptions. Check the listed events directly against public
        mainnet receipts, without a wallet.
      </PageTitle>
      <Records />
    </>
  );
}
