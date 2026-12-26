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
          ? "Pay a supplier from your wallet’s cUSDCMock balance. If you’re using a fund payment, claim it first. Check the exact amount before signing."
          : "Before you ship, compare what your wallet received with the unpaid invoice. A successful transaction alone doesn’t tell you how much arrived."}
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
