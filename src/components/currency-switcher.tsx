"use client";

import { useTransition } from "react";
import { setDisplayCurrencyAction } from "@/lib/actions";
import { toast } from "@/components/toast";
import { cn } from "@/lib/utils";

export function CurrencySwitcher({ currency }: { currency: string }) {
  const [pending, startTransition] = useTransition();
  const active = currency === "LBP" ? "LBP" : "USD";

  return (
    <div
      role="group"
      aria-label="Display currency"
      className="flex rounded-lg border border-line p-0.5"
    >
      {(["USD", "LBP"] as const).map((code) => (
        <button
          key={code}
          type="button"
          disabled={pending}
          aria-pressed={active === code}
          onClick={() => {
            const fd = new FormData();
            fd.set("currency", code);
            startTransition(async () => {
              await setDisplayCurrencyAction(fd);
              toast(`Prices shown in ${code}`);
            });
          }}
          className={cn(
            "h-8 rounded px-2 text-xs font-semibold max-sm:h-10",
            active === code ? "bg-ink text-surface" : "text-subtle",
          )}
        >
          {code}
        </button>
      ))}
    </div>
  );
}
