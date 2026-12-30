import { NextResponse } from "next/server";
import { parseBody, withPermissionAndRateLimit } from "@/lib/server/api-helpers";
import { issueTicket, wrongAddress } from "@/lib/server/services/session-ticket.service";
import { getActiveTenant } from "@/lib/server/tenant";
import { startSessionSchema } from "@/lib/validation/session";

/** Gives the browser a ticket, and nothing else about the host. */
export const POST = withPermissionAndRateLimit(["hosts:connect"], async (request, user) => {
  // Else the session would be in the name of someone who did not open it.
  if (user.impersonated) return NextResponse.json({ error: "You cannot connect while you look as someone else" }, { status: 403 });
  const elsewhere = wrongAddress(request.headers.get("origin"));
  if (elsewhere) return NextResponse.json({ error: elsewhere }, { status: 403 });
  const parsed = parseBody(startSessionSchema, await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error }, { status: 400 });
  const issued = await issueTicket({ tenantId: (await getActiveTenant(user)).id, userId: user.id }, parsed.data);
  if ("error" in issued) return NextResponse.json(issued, { status: 404 });
  return NextResponse.json({ data: issued });
});
