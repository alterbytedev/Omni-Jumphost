import { z } from "zod";
import { passwordConfirmSchema } from "./user";

const required = (message: string, max = 200) => z.string().trim().min(1, message).max(max, `Use at most ${max} characters`);
/** Never shown again after it was saved. Empty: the saved one stays, the server checks whether there is one. */
const secret = z.string().max(500, "Use at most 500 characters").optional();

export const appNameField = z.string().trim().min(2, "Use at least 2 characters").max(40, "Use at most 40 characters");
export const appNameSchema = z.object({ name: appNameField });

const HOST = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/i;
/** "noreply@example.com", or with a name before it: "Acme <noreply@example.com>". */
const SENDER = /^(?:[^<>"\r\n@]+ <[^\s<>@,]+@[^\s<>@,]+\.[^\s<>@,]+>|[^\s<>@,]+@[^\s<>@,]+\.[^\s<>@,]+)$/;

/** The fields have the names of the settings, see settings.ts. Used by the wizard and by Site settings. */
export const emailSettingsSchema = z.object({
  SMTP_HOST: required("Enter the mail server").regex(HOST, "Only the name of the server, such as smtp.example.com"),
  SMTP_PORT: z.number("Enter the port").int("Enter a whole number").min(1, "Use 1 to 65535").max(65535, "Use 1 to 65535"),
  SMTP_USER: required("Enter the user"),
  SMTP_PASS: secret,
  SMTP_FROM: required("Enter the sender").regex(SENDER, "Enter an address, such as noreply@example.com"),
});

export const storageSettingsSchema = z.object({
  // It becomes a part of the address of the server.
  R2_ACCOUNT_ID: required("Enter the account ID").regex(/^[a-z0-9]+(\.(eu|fedramp))?$/i, "Only letters and numbers, as Cloudflare shows it"),
  R2_ACCESS_KEY_ID: required("Enter the access key ID"),
  R2_SECRET_ACCESS_KEY: secret,
  R2_BUCKET_NAME: required("Enter the name of the bucket").regex(/^[a-z0-9.-]+$/, "Small letters, numbers and dashes"),
  R2_PUBLIC_URL: z.url({ protocol: /^https$/, error: "Enter an address that starts with https://" }).optional(),
});

/** In the dashboard, the person also types their own password. */
export const emailChangeSchema = z.object({ ...emailSettingsSchema.shape, ...passwordConfirmSchema.shape });
export const storageChangeSchema = z.object({ ...storageSettingsSchema.shape, ...passwordConfirmSchema.shape });
