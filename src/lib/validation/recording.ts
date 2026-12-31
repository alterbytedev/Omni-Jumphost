import { z } from "zod";

/** What can be recorded. The first is on in a new install, the screens are not: see recording-settings.service.ts. */
export const RECORDING_KINDS = ["terminal", "rdp", "browser"] as const;
export type RecordingKind = (typeof RECORDING_KINDS)[number];
export type RecordingSettings = Record<RecordingKind, boolean>;

export const recordingSettingSchema = z.object({ kind: z.enum(RECORDING_KINDS), isOn: z.boolean() });
