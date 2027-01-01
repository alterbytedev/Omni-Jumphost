import { z } from "zod";
import { FOLDER_COLORS } from "@/lib/host-folders";

export const HOST_PROTOCOLS = ["ssh", "telnet", "rdp", "browser-public", "browser-private"] as const;
export type HostProtocol = (typeof HOST_PROTOCOLS)[number];
/** A browser on the jump host has no port: 0. */
export const DEFAULT_PORTS: Record<HostProtocol, number> = { ssh: 22, telnet: 23, rdp: 3389, "browser-public": 0, "browser-private": 0 };
export const PROTOCOL_NAMES: Record<HostProtocol, string> = {
  ssh: "SSH", telnet: "TELNET", rdp: "RDP", "browser-public": "Public browser", "browser-private": "Private browser",
};
/** A Chromium on the jump host. Its `address` is the page it starts with, and may be empty. */
export const isBrowser = (protocol: string): boolean => protocol === "browser-public" || protocol === "browser-private";

/** The form checks with it in the browser, the action again on the server. */
export const hostSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(80, "Use at most 80 characters"),
  folder: z
    .string()
    .max(200, "Use at most 200 characters")
    // Spaces around a slash, and a slash at an end, would make folders without a name.
    .transform((text) => text.split("/").map((part) => part.trim()).filter(Boolean).join("/"))
    .optional(),
  protocol: z.enum(HOST_PROTOCOLS, "Choose one"),
  /** Where the host is, or the start page of a browser. */
  address: z.string().trim().max(253, "Use at most 253 characters").optional(),
  port: z.number("Enter a number").int("Use a whole number").min(1, "Use 1 to 65535").max(65535, "Use 1 to 65535").optional(),
  /** Telnet devices may ask for a password only, or for nothing. */
  username: z.string().trim().max(120, "Use at most 120 characters").optional(),
  /** Empty on a change keeps the saved one. */
  password: z.string().max(256, "Use at most 256 characters").optional(),
  /** SSH only. "" signs in with the password alone. */
  sshKeyId: z.string().max(64).optional(),
  oldAlgorithms: z.boolean(),
  /** SSH and RDP: save no password, and ask for it at each connect. */
  askLogin: z.boolean(),
  notes: z.string().trim().max(2000, "Use at most 2000 characters").optional(),
}).superRefine(({ protocol, address = "", username, askLogin }, context) => {
  const refuse = (path: string, message: string) => context.addIssue({ code: "custom", path: [path], message });
  if (isBrowser(protocol)) {
    if (address && !/^https?:\/\/\S+$/.test(address)) refuse("address", "Start with http:// or https://");
    return;
  }
  if (!address) refuse("address", "Enter an IP address or a name");
  else if (!/^[A-Za-z0-9._:-]+$/.test(address)) refuse("address", "Only the IP address or name, without spaces, slashes or a port before it");
  if (protocol !== "telnet" && !username && !askLogin) refuse("username", "Enter the username");
});
export type HostInput = z.infer<typeof hostSchema>;

/** Only these sign in by themselves: Telnet is typed on the screen, and a browser has no login. */
export const canAskLogin = (protocol: string): boolean => protocol === "ssh" || protocol === "rdp";

/** A host as its form shows it. Without the password: a browser never gets that again. */
export interface HostDetails {
  id: string;
  name: string;
  folder: string;
  protocol: HostProtocol;
  address: string;
  port: number;
  username: string;
  oldAlgorithms: boolean;
  askLogin: boolean;
  notes: string;
  /** "" without a key. */
  sshKeyId: string;
}

/** The name of one folder, not a path. */
export const folderSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(60, "Use at most 60 characters").regex(/^[^/\\]*$/, "Leave out / and \\"),
});

/** How a folder is marked. "" is no color. */
export const folderMarkSchema = z.object({
  color: z.enum(["", ...FOLDER_COLORS], "Choose one"),
  isProduction: z.boolean(),
});
export type FolderMarkInput = z.infer<typeof folderMarkSchema>;

/** A new SSH key: made here, or one that someone brings. */
export const sshKeySchema = z
  .object({
    name: z.string().trim().min(1, "Enter a name").max(60, "Use at most 60 characters"),
    source: z.enum(["generate", "import"]),
    type: z.enum(["ed25519", "rsa"], "Choose one").optional(),
    privateKey: z
      .string()
      .max(16000, "Use at most 16000 characters")
      .transform((text) => text.replace(/\r\n?/g, "\n").trim())
      .refine((text) => !text || /^-----BEGIN [A-Z0-9 ]*PRIVATE KEY-----\n[\s\S]+\n-----END [A-Z0-9 ]*PRIVATE KEY-----$/.test(text), "Paste the whole private key, with its BEGIN and END lines (OpenSSH or PEM, not PuTTY)")
      .optional(),
    passphrase: z.string().max(256, "Use at most 256 characters").optional(),
  })
  .superRefine(({ source, privateKey }, context) => {
    if (source === "import" && !privateKey) context.addIssue({ code: "custom", path: ["privateKey"], message: "Upload or paste the private key" });
  });
export type SshKeyInput = z.infer<typeof sshKeySchema>;
