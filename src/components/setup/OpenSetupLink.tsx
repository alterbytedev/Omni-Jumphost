"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Callout, Spinner } from "@/components/ui";
import { explainError } from "@/lib/browser-errors";
import { openSetupLink } from "@/lib/server/setup-actions";

/**
 * Opens the wizard with the key behind the # of the address. A browser never sends that part, so it is in no
 * log. It also leaves the address at once, so it is not in the history. Without a key: how to get a link.
 */
export function OpenSetupLink({ children }: { children: ReactNode }) {
  const router = useRouter();
  const [state, setState] = useState<"none" | "opening" | { error: string }>("none");

  useEffect(() => {
    async function open() {
      const key = new URLSearchParams(window.location.hash.slice(1)).get("key");
      if (!key) return;
      window.history.replaceState(null, "", window.location.pathname);
      setState("opening");
      try {
        const formData = new FormData();
        formData.set("key", key);
        const result = await openSetupLink(formData);
        if (result?.error) setState({ error: result.error });
        else router.refresh();
      } catch (error) {
        setState({ error: explainError(error) });
      }
    }
    void open();
    // The link was pasted in a tab that shows this page already: only the part behind the # changes.
    window.addEventListener("hashchange", open);
    return () => window.removeEventListener("hashchange", open);
  }, [router]);

  if (state === "opening") {
    return (
      <p className="flex items-center gap-2" role="status">
        <Spinner /> Opening…
      </p>
    );
  }
  return (
    <div className="space-y-3">
      {typeof state === "object" && (
        <div role="alert">
          <Callout variant="warning">{state.error}</Callout>
        </div>
      )}
      {children}
    </div>
  );
}
