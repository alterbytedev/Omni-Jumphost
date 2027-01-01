import { NextResponse } from "next/server";
import { toCsvFile } from "@/lib/csv";
import { withPermissionAndRateLimit } from "@/lib/server/api-helpers";
import { exportActivity } from "@/lib/server/services/activity.service";
import { getActiveTenant } from "@/lib/server/tenant";
import { activityParamsSchema, toActivityFilter } from "@/lib/validation/activity";

/** The activity log of the own tenant as a CSV file. */
export const GET = withPermissionAndRateLimit(["tenant:activity"], async (request, user) => {
  const params = activityParamsSchema.parse(Object.fromEntries(request.nextUrl.searchParams));
  const tenant = await getActiveTenant(user);
  const entries = await exportActivity(tenant.id, toActivityFilter(params, undefined, tenant.timeZone));
  const file = toCsvFile([
    ["When (UTC)", "Who", "Action", "What", "Notes"],
    ...entries.map(({ createdAt, actor, action, summary, notes }) => [createdAt.toISOString(), actor, action, summary, notes]),
  ]);
  return new NextResponse(file, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="activity-${new Date().toISOString().slice(0, 10)}.csv"`,
      "Cache-Control": "no-store",
    },
  });
});
