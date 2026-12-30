import { NextResponse } from "next/server";
import { toCsvFile } from "@/lib/csv";
import { withPermissionAndRateLimit } from "@/lib/server/api-helpers";
import { exportActivity } from "@/lib/server/services/activity.service";
import { getActiveTenant } from "@/lib/server/tenant";

/** The activity log of the own tenant as a CSV file. */
export const GET = withPermissionAndRateLimit(["tenant:activity"], async (_request, user) => {
  const entries = await exportActivity((await getActiveTenant(user)).id);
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
