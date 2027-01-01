import { NextResponse } from "next/server";
import { withPermissionAndRateLimit } from "@/lib/server/api-helpers";
import { getPermissions } from "@/lib/server/permissions";
import { seesAllHosts } from "@/lib/server/services/grant.service";
import { readReach } from "@/lib/server/services/host-reach.service";
import { getActiveTenant } from "@/lib/server/tenant";

/** Which of the hosts of this person answer. */
export const GET = withPermissionAndRateLimit(["hosts:connect"], async (_request, user) => {
  const [tenant, permissions] = await Promise.all([getActiveTenant(user), getPermissions(user)]);
  const reach = await readReach(tenant.id, { userId: user.id, seesAll: seesAllHosts(permissions) });
  return NextResponse.json({ data: reach }, { headers: { "Cache-Control": "no-store" } });
});
