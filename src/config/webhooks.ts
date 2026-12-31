import "server-only";

import type { Webhook } from "@/lib/server/webhook-kind";

/** Who may send us messages, by the last part of the address: `/api/webhooks/<sender>`. */
export const webhooks: Readonly<Record<string, Webhook>> = {
};
