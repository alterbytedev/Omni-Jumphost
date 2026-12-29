import "server-only";

import { sendNotification, WebPushError } from "web-push";
import { prisma } from "@/lib/server/prisma";
import { reportError } from "@/lib/server/report-error";
import { getPushKeys } from "@/lib/server/settings";
import type { PushDevice } from "@/lib/validation/push";

const TIME_LIMIT_MS = 10_000;
const MAX_DEVICES = 10;
const DEVICE = { id: true, endpoint: true, p256dh: true, auth: true } as const;

/** What shows on a locked screen: a title and a page of the dashboard, never more. */
export interface PushMessage {
  title: string;
  href: string;
}

interface Device {
  id: string;
  endpoint: string;
  p256dh: string;
  auth: string;
}

/** Sends to the devices of these people that are still signed in. Never throws. */
export async function sendPush(userIds: string[], { title, href }: PushMessage): Promise<void> {
  try {
    const vapidDetails = await getPushKeys();
    if (!vapidDetails) return;
    // All: at most a few devices a person.
    const devices = await prisma.pushSubscription.findMany({
      where: { userId: { in: userIds }, session: { expiresAt: { gt: new Date() } } },
      select: DEVICE,
    });
    const body = JSON.stringify({ title, href });
    await Promise.all(devices.map((device) => sendToDevice(device, body, { vapidDetails, timeout: TIME_LIMIT_MS })));
  } catch (error) {
    await reportError(error, "push");
  }
}

/** Whether it was sent. A failure is in the error log or, for a device that is gone, ends the device. */
async function sendToDevice({ id, endpoint, p256dh, auth }: Device, body: string, options: Parameters<typeof sendNotification>[2]) {
  try {
    await sendNotification({ endpoint, keys: { p256dh, auth } }, body, options);
    return true;
  } catch (error) {
    const status = error instanceof WebPushError ? error.statusCode : undefined;
    // The browser ended it: this address will never work again.
    if (status === 404 || status === 410) {
      await prisma.pushSubscription.deleteMany({ where: { id } });
      return false;
    }
    // A text of our own: the error of the package holds the address of the device.
    const reason = status ? `status ${status}` : error instanceof Error ? error.name : "unknown";
    await reportError(new Error(`A push notification was not sent: ${reason}`), "push");
    return false;
  }
}

/** What a browser needs to subscribe. Null when the keys cannot be read: then nothing is sent, see settings.ts. */
export async function getPushPublicKey(): Promise<string | null> {
  return (await getPushKeys())?.publicKey ?? null;
}

export async function isDeviceSaved(userId: string, sessionId: string, device: PushDevice): Promise<boolean> {
  return Boolean(await prisma.pushSubscription.findFirst({ where: { userId, sessionId, ...device }, select: { id: true } }));
}

/** A browser has one address: used by another person or a new sign-in, it moves there. */
export async function saveDevice(userId: string, sessionId: string, { endpoint, p256dh, auth }: PushDevice): Promise<void> {
  const data = { userId, sessionId, p256dh, auth, createdAt: new Date() };
  await prisma.pushSubscription.upsert({ where: { endpoint }, create: { endpoint, ...data }, update: data });
  // All: what is over the limit, which is one device.
  const tooMany = await prisma.pushSubscription.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    skip: MAX_DEVICES,
    select: { id: true },
  });
  if (tooMany.length > 0) await prisma.pushSubscription.deleteMany({ where: { id: { in: tooMany.map(({ id }) => id) } } });
}

export async function removeDevice(userId: string, endpoint: string): Promise<void> {
  await prisma.pushSubscription.deleteMany({ where: { endpoint, userId } });
}

/** To this device only, and waited for, so the person hears when it does not work. */
export async function sendTest(userId: string, endpoint: string): Promise<boolean> {
  const vapidDetails = await getPushKeys();
  const device = await prisma.pushSubscription.findFirst({ where: { endpoint, userId }, select: DEVICE });
  if (!vapidDetails || !device) return false;
  const body = JSON.stringify({ title: "Notifications work on this device", href: "/dashboard/settings" } satisfies PushMessage);
  return sendToDevice(device, body, { vapidDetails, timeout: TIME_LIMIT_MS });
}
