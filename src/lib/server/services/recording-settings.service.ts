import "server-only";

import { prisma } from "@/lib/server/prisma";
import { RECORDING_KINDS, type RecordingKind, type RecordingSettings } from "@/lib/validation/recording";
import type { HostProtocol } from "@/lib/validation/host";

/** Which sessions are recorded, the same for every tenant. A super admin sets it in the site settings. */
const KEYS: Record<RecordingKind, string> = { terminal: "RECORD_TERMINAL", rdp: "RECORD_RDP", browser: "RECORD_BROWSER" };
const DEFAULTS: RecordingSettings = { terminal: true, rdp: false, browser: false };

const kindOf = (type: string): RecordingKind => (type === "rdp" ? "rdp" : type.startsWith("browser-") ? "browser" : "terminal");

export async function readRecordingSettings(): Promise<RecordingSettings> {
  // All: one row for each kind.
  const rows = await prisma.appSetting.findMany({ where: { key: { in: Object.values(KEYS) } } });
  const saved = new Map(rows.map(({ key, value }) => [key, value]));
  return Object.fromEntries(
    RECORDING_KINDS.map((kind) => [kind, saved.has(KEYS[kind]) ? saved.get(KEYS[kind]) === "on" : DEFAULTS[kind]])
  ) as RecordingSettings;
}

export async function saveRecordingSetting(kind: RecordingKind, isOn: boolean): Promise<void> {
  const key = KEYS[kind];
  const value = isOn ? "on" : "off";
  await prisma.appSetting.upsert({ where: { key }, create: { key, value }, update: { value } });
}

export async function isRecorded(type: HostProtocol): Promise<boolean> {
  return (await readRecordingSettings())[kindOf(type)];
}

/** For the page, so it can tell people before they connect. */
export async function markRecorded<T extends { type: string }>(hosts: T[]): Promise<(T & { isRecorded: boolean })[]> {
  const settings = await readRecordingSettings();
  return hosts.map((host) => ({ ...host, isRecorded: settings[kindOf(host.type)] }));
}
