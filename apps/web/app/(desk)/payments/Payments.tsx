"use client";

import { useFragment } from "@/lib/useFragment";
import { PageTitle, Tabs } from "@/components/ui";
import { Check } from "./Check";
import { Pay } from "./Pay";

export function Payments() {
  const [fragment, move] = useFragment();
  const send = fragment === "send";
  return (
    <>
      <PageTitle section="Confidential cash · BSC testnet" title="Payments">
        {send
          ? "Pay a supplier in cUSDCMock. Check the exact amount before signing."
          : "A confirmed transaction can move zero tokens. Open the actual receipt before you let a shipment leave."}
      </PageTitle>
      <div className="column">
        <Tabs
          label="Payment task"
          items={[
            ["check", "Check receipt"],
            ["send", "Send payment"],
          ]}
          value={send ? "send" : "check"}
          onChange={(key) => move(key === "send" ? "send" : "")}
        />
        {send ? <Pay /> : <Check key={fragment} hash={fragment} move={move} />}
      </div>
    </>
  );
}
