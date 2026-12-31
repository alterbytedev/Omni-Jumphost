import { NextResponse } from "next/server";
import { withPermissionAndRateLimit } from "@/lib/server/api-helpers";
import { exportCsv } from "@/lib/server/services/host-import.service";
import { getActiveTenant } from "@/lib/server/tenant";

/** All hosts of the own tenant as a CSV file, without passwords. */
export const GET = withPermissionAndRateLimit(["hosts:manage"], async (_request, user) => {
  const csv = await exportCsv({ tenant: await getActiveTenant(user), user });
  return new NextResponse(csv, {
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": 'attachment; filename="hosts.csv"', "Cache-Control": "no-store" },
  });
});
