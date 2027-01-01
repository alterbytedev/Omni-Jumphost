import { z } from "zod";
import { TIME_ZONE_VALUES } from "@/lib/time-zones";
import { TENANT_ROLES } from "@/lib/rbac";
import { emailSchema } from "./user";

export const tenantNameSchema = z.object({
  name: z
    .string()
    .trim()
    .min(2, "Use at least 2 characters")
    .max(60, "Use at most 60 characters")
    // The name is in the emails we send, so it must not carry a link.
    .regex(/^[^/<>]*$/, "Leave out / < and >"),
});

/** A new tenant starts with an invitation for its first admin. */
export const tenantSchema = tenantNameSchema.extend({ email: emailSchema });

export const tenantAdminSchema = z.object({ email: emailSchema });

export const inviteSchema = z.object({
  email: emailSchema,
  role: z.enum(TENANT_ROLES, "Choose a role"),
});

/** With one team there is a link to pass on; an invitation by email only when asked for. */
export const addMemberSchema = inviteSchema.extend({ byEmail: z.boolean() });

export const memberRoleSchema = z.object({ role: z.enum(TENANT_ROLES, "Choose a role") });

export const logRetentionSchema = z.object({
  days: z.number("Enter a number").int("Use a whole number").min(1, "Use 1 to 3650").max(3650, "Use 1 to 3650"),
});

export const timeZoneSchema = z.object({ timeZone: z.enum(TIME_ZONE_VALUES, "Choose a time zone") });

const minutes = z.number("Enter a number").int("Use a whole number").min(0, "Use 0 to 10080").max(10_080, "Use 0 to 10080");

/** 0 is no limit. 10080 is a week. */
export const sessionLimitsSchema = z.object({ idleMinutes: minutes, maxMinutes: minutes });
export type SessionLimits = z.infer<typeof sessionLimitsSchema>;
