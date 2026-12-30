import "server-only";

import type { Webhook } from "@/lib/server/webhook-kind";
// automation:start
import { readOwnMessage } from "@/lib/server/webhook-kind";
import { automation } from "./systems";
// automation:end

/** Who may send us messages, by the last part of the address: `/api/webhooks/<sender>`. */
export const webhooks: Readonly<Record<string, Webhook>> = {
  // automation:start
  ...(automation && {
    automation: {
      read: readOwnMessage(automation.secret),
      events: {
      },
    },
  }),
  // automation:end
};
