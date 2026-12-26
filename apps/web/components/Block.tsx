"use client";

import { useEffect, useState } from "react";
import { useDesk } from "./Desk";
import { EXPLORER } from "@window-two/settlement/network";

export function Block() {
  const { client } = useDesk();
  const [height, setHeight] = useState<bigint | null>();
  useEffect(() => {
    let ignore = false;
    let timer: number | undefined;
    async function refresh() {
      try {
        const number = await client.getBlockNumber({ cacheTime: 0 });
        if (!ignore) setHeight(number);
      } catch {
        if (!ignore) setHeight(null);
      }
      if (!ignore) timer = window.setTimeout(refresh, 15_000);
    }
    void refresh();
    return () => {
      ignore = true;
      window.clearTimeout(timer);
    };
  }, [client]);
  if (height == null) return <span>{height === null ? "RPC offline" : "Chain 97"}</span>;
  return (
    <a
      href={`${EXPLORER}/block/${height}`}
      title="Latest sampled BSC testnet block"
      target="_blank"
      rel="noreferrer"
    >
      #{height.toString()}
    </a>
  );
}
