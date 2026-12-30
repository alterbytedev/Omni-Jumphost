import { z } from "zod";

export const HOST_PROTOCOLS = ["ssh", "rdp"] as const;
export type HostProtocol = (typeof HOST_PROTOCOLS)[number];
export const DEFAULT_PORTS: Record<HostProtocol, number> = { ssh: 22, rdp: 3389 };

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
  address: z.string().trim().min(1, "Enter an IP address or a name").max(253, "Use at most 253 characters")
    .regex(/^[A-Za-z0-9._:-]+$/, "Only the IP address or name, without spaces, slashes or a port before it"),
  port: z.number("Enter a number").int("Use a whole number").min(1, "Use 1 to 65535").max(65535, "Use 1 to 65535").optional(),
  username: z.string().trim().min(1, "Enter the username").max(120, "Use at most 120 characters"),
  /** Empty on a change keeps the saved one. */
  password: z.string().max(256, "Use at most 256 characters").optional(),
  oldAlgorithms: z.boolean(),
  notes: z.string().trim().max(2000, "Use at most 2000 characters").optional(),
});
export type HostInput = z.infer<typeof hostSchema>;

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
  notes: string;
}
