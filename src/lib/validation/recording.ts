import { z } from "zod";

/** What can be recorded. The first is on in a new install, the screens are not: see recording-settings.service.ts. */
export const RECORDING_KINDS = ["terminal", "rdp", "browser"] as const;
export type RecordingKind = (typeof RECORDING_KINDS)[number];
export type RecordingSettings = Record<RecordingKind, boolean>;

export const recordingSettingSchema = z.object({ kind: z.enum(RECORDING_KINDS), isOn: z.boolean() });

/** Where recordings are copied to. The gateway does the copying: services/gateway/src/storage.ts. */
export const STORAGE_KINDS = ["none", "s3", "sftp", "smb", "webdav"] as const;
export type StorageKind = (typeof STORAGE_KINDS)[number];
export const STORAGE_NAMES: Record<StorageKind, string> = { none: "Off", s3: "S3-compatible", sftp: "SFTP", smb: "SMB (Windows share, NAS)", webdav: "WebDAV" };

const text = (most = 200) => z.string().trim().max(most, `Use at most ${most} characters`).optional();
/** What has to be filled in for each kind, besides the username and the secret. */
const NEEDED = { s3: ["bucket"], sftp: ["host"], smb: ["host", "share"], webdav: ["url"] } as const;
const ASK = { host: "Enter the server", share: "Enter the share", url: "Enter the address", bucket: "Enter the bucket" };

export const storageSchema = z
  .object({
    kind: z.enum(STORAGE_KINDS),
    host: text(),
    port: z.number("Enter a number").int("Enter a number").min(1, "Enter a port from 1 to 65535").max(65535, "Enter a port from 1 to 65535").optional(),
    share: text(80),
    url: z.url({ protocol: /^https?$/, error: "Start with https:// or http://" }).max(300).optional(),
    region: text(40),
    bucket: text(80),
    folder: text(),
    username: text(),
    /** A password or secret key. Empty keeps the saved one, for the same server and account. */
    secret: text(500),
    privateKey: text(12_000),
    deleteLocal: z.boolean(),
    password: z.string("Enter your password").min(1, "Enter your password").max(128),
  })
  .superRefine((data, context) => {
    if (data.kind === "none") return;
    for (const name of [...NEEDED[data.kind], "username" as const]) {
      if (!data[name]) context.addIssue({ code: "custom", path: [name], message: name === "username" ? "Enter the username or access key ID" : ASK[name] });
    }
    for (const name of ["share", "folder"] as const) {
      if (/[;"<>|*?]|(^|[\\/])\.\.?([\\/]|$)/.test(data[name] ?? "")) context.addIssue({ code: "custom", path: [name], message: 'Leave out ; " < > | * ? and ".."' });
    }
  });
export type StorageInput = z.infer<typeof storageSchema>;

/** As saved, encrypted. */
export type RecordingStorage = Omit<StorageInput, "kind" | "password"> & {
  kind: Exclude<StorageKind, "none">;
  /** Of an SFTP server, from the first test. */
  hostKey?: string;
  /** Recordings from before this are not copied. */
  since: string;
};

/** What the page may know: never the password or key. */
export type StorageView = Omit<RecordingStorage, "secret" | "privateKey" | "hostKey" | "since"> & { hasSecret: boolean; hasKey: boolean };
