"use client";

import { useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { Reach } from "@/lib/server/services/host-reach.service";

const AGAIN_MS = 2 * 60_000;
const SOON_MS = 5000;

/** Which hosts answer, by id, asked now and then while the tab is looked at. */
export function useReach(isWanted: boolean): Reach["up"] {
  const [up, setUp] = useState<Reach["up"]>({});
  useEffect(() => {
    if (!isWanted) return;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let hasLeft = false;
    async function ask() {
      let wait = AGAIN_MS;
      if (document.visibilityState === "visible") {
        try {
          const reach = await apiFetch<Reach>("/api/hosts/reach");
          if (hasLeft) return;
          if (reach?.up) setUp(reach.up);
          if (reach?.pending) wait = SOON_MS;
        } catch {
          // No dots is no reason to disturb.
        }
      }
      if (!hasLeft) timer = setTimeout(ask, wait);
    }
    void ask();
    return () => {
      hasLeft = true;
      clearTimeout(timer);
    };
  }, [isWanted]);
  return up;
}
