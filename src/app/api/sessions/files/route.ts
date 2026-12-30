import { NextResponse } from "next/server";
import { withPermissionAndRateLimit } from "@/lib/server/api-helpers";
import { issueFilesTicket, wrongAddress } from "@/lib/server/services/session-ticket.service";
import { getActiveTenant } from "@/lib/server/tenant";

/** A ticket for one request about the own files on the jump host. */
export const POST = withPermissionAndRateLimit(["hosts:connect"], async (request, user) => {
  if (user.impersonated) return NextResponse.json({ error: "You cannot open files while you look as someone else" }, { status: 403 });
  const elsewhere = wrongAddress(request.headers.get("origin"));
  if (elsewhere) return NextResponse.json({ error: elsewhere }, { status: 403 });
  return NextResponse.json({ data: issueFilesTicket({ tenantId: (await getActiveTenant(user)).id, userId: user.id }) });
});
