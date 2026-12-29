import { z } from "zod";
import { appNameField } from "./settings";

export const setupLinkSchema = z.object({ key: z.string().min(1).max(100) });

/** Who the app is for, and apart from that who can sign up: one never decides the other. */
export const setupAppSchema = z.object({
  name: appNameField,
  audience: z.enum(["team", "customers"], "Choose who this app is for"),
  signup: z.enum(["invited", "anyone"], "Choose who can sign up"),
});
