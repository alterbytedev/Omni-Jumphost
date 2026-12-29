"use client";

import { useOptimistic } from "react";
import { SettingsRow, SettingsSection } from "@/components/layout/SettingsSection";
import { NativeSelect, NativeSelectOption, Status } from "@/components/ui";
import { PROVIDER_NAMES, type PaymentProvider } from "@/config/payment-providers";
import { useServerAction } from "@/hooks";
import { savePaymentProvider } from "@/lib/server/payment-actions";
import { PAYMENT_PROVIDERS, type PaymentChoice } from "@/lib/validation/payment";

interface PaymentSettingProps {
  current: PaymentChoice;
  keysSet: Record<PaymentProvider, boolean>;
}

export function PaymentSetting({ current, keysSet }: PaymentSettingProps) {
  const [provider, setProvider] = useOptimistic(current);
  const { run, pending } = useServerAction();

  function save(choice: PaymentChoice) {
    run(() => {
      setProvider(choice);
      const formData = new FormData();
      formData.set("paymentProvider", choice);
      return savePaymentProvider(formData);
    }, "Configuration updated");
  }

  return (
    <SettingsSection title="Payments" description="Who takes the money of your customers.">
      <SettingsRow
        title="Payment provider"
        description={
          provider === "none"
            ? "Nothing is charged. Pick Stripe for cards abroad, or Xendit for rupiah in Indonesia. Keys go in the environment."
            : provider === "xendit"
              ? "Rupiah, one-time payments. Keys: XENDIT_SECRET_KEY and XENDIT_CALLBACK_TOKEN."
              : "Dollars, one-time payments and subscriptions. Keys: STRIPE_SECRET_KEY and STRIPE_WEBHOOK_SECRET."
        }
      >
        <span className="max-sm:hidden">
          {provider !== "none" && (
            <Status tone={keysSet[provider] ? "success" : "warning"}>
              {keysSet[provider] ? "Keys set" : "Keys missing"}
            </Status>
          )}
        </span>
        <NativeSelect
          aria-label="Payment provider"
          value={provider}
          disabled={pending}
          onChange={(event) => save(event.target.value as PaymentChoice)}
        >
          {PAYMENT_PROVIDERS.map((name) => (
            <NativeSelectOption key={name} value={name}>
              {name === "none" ? "None" : PROVIDER_NAMES[name]}
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </SettingsRow>
    </SettingsSection>
  );
}
