import "server-only";

import { prisma } from "@/lib/server/prisma";

const CLOSED = "closed";

/**
 * Whether the note to turn on the second step shows now. It does so once in the life of an account: in the first
 * session that needs it, until it is closed there.
 */
export async function takeSecondStepNotice(userId: string, sessionId: string): Promise<boolean> {
  // Only the first session claims it, also when two open at the same moment.
  await prisma.user.updateMany({ where: { id: userId, secondStepNotice: null }, data: { secondStepNotice: sessionId } });
  const found = await prisma.user.findUnique({ where: { id: userId }, select: { secondStepNotice: true } });
  return found?.secondStepNotice === sessionId;
}

export async function closeSecondStepNotice(userId: string): Promise<void> {
  await prisma.user.update({ where: { id: userId }, data: { secondStepNotice: CLOSED } });
}
