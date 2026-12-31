import "server-only";

import { prisma } from "@/lib/server/prisma";
import type { SessionLimits } from "@/lib/validation/tenant";

export async function readSessionLimits(tenantId: string): Promise<SessionLimits> {
  const tenant = await prisma.tenant.findUnique({ where: { id: tenantId }, select: { idleMinutes: true, maxSessionMinutes: true } });
  return { idleMinutes: tenant?.idleMinutes ?? 30, maxMinutes: tenant?.maxSessionMinutes ?? 480 };
}

export async function setSessionLimits(tenantId: string, { idleMinutes, maxMinutes }: SessionLimits): Promise<void> {
  await prisma.tenant.update({ where: { id: tenantId }, data: { idleMinutes, maxSessionMinutes: maxMinutes } });
}
