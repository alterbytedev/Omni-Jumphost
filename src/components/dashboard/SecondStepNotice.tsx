"use client";

import { useState } from "react";
import { Callout } from "@/components/ui";
import { Link } from "@/components/ui/link";
import { closeSecondStepNoticeAction } from "@/lib/server/second-step-actions";

/** Says once why the platform pages are not there. See second-step-notice.service.ts */
export function SecondStepNotice() {
  const [isClosed, setIsClosed] = useState(false);
  if (isClosed) return null;

  return (
    <Callout
      variant="warning"
      // Above a page that fills the window it is a thin line, so the screen of a host keeps its room.
      className="mb-3 group-has-data-fill/app:mb-0 group-has-data-fill/app:items-center group-has-data-fill/app:rounded-none group-has-data-fill/app:border-x-0 group-has-data-fill/app:border-t-0 group-has-data-fill/app:py-0.5 group-has-data-fill/app:text-xs"
      onDismiss={() => {
        setIsClosed(true);
        void closeSecondStepNoticeAction();
      }}
    >
      Turn on two-factor sign-in under <Link href="/dashboard/settings" className="underline underline-offset-4">Account settings</Link>. Until then the
      platform pages are closed for you.
    </Callout>
  );
}
