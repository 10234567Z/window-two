"use client";
import { useEffect, useState } from "react";

/** Only public transaction identifiers or view names belong in URL fragments. */
export function useFragment() {
  const [current, setCurrent] = useState("");
  useEffect(() => {
    const update = () => {
      const fragment = window.location.hash.slice(1);
      if (fragment !== "main") setCurrent(fragment);
    };
    update();
    window.addEventListener("hashchange", update);
    window.addEventListener("popstate", update);
    return () => {
      window.removeEventListener("hashchange", update);
      window.removeEventListener("popstate", update);
    };
  }, []);
  function move(fragment: string) {
    const next = `${window.location.pathname}${fragment ? "#" + fragment : ""}`;
    window.history.pushState(null, "", next);
    setCurrent(fragment);
  }
  return [current, move] as const;
}
