import { z } from "zod";

export const groupSchema = z.object({
  name: z.string().trim().min(1, "Enter a name").max(80, "Use at most 80 characters"),
  memberIds: z.array(z.string().max(40)).max(500),
});
export type GroupInput = z.infer<typeof groupSchema>;

export const grantSchema = z.object({
  /** `group:<id>` or `member:<id>`. */
  who: z.string("Choose a person or a group").regex(/^(group|member):[A-Za-z0-9_-]{1,40}$/, "Choose a person or a group"),
  /** The last day, such as 2027-01-31. Empty: until it is removed. */
  until: z.iso.date("Choose a day").optional(),
});
export type GrantInput = z.infer<typeof grantSchema>;

/** One host, or a folder with all in it. */
export const grantTargetSchema = z.union([
  z.strictObject({ hostId: z.string().min(1).max(60) }),
  z.strictObject({ folder: z.string().min(1).max(200) }),
]);
export type GrantTarget = z.infer<typeof grantTargetSchema>;
