import { z } from "zod";
import { PAYMENT_PROVIDER_IDS } from "@/config/payment-providers";

/** "none" first: nothing is charged until an admin picks a provider. */
export const PAYMENT_PROVIDERS = ["none", ...PAYMENT_PROVIDER_IDS] as const;
export type PaymentChoice = (typeof PAYMENT_PROVIDERS)[number];

export const paymentProviderSchema = z.object({
  paymentProvider: z.enum(PAYMENT_PROVIDERS, "Choose a payment provider"),
});
