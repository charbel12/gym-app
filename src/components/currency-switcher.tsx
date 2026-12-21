"use client";

import { useEffect, useState, useTransition } from "react";
import { faCheck } from "@fortawesome/free-solid-svg-icons";
import {
  setDisplayCurrencyAction,
  setUsdToLbpRateAction,
} from "@/lib/actions";
import { FaIcon } from "@/components/fa-icon";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

export function CurrencySwitcher({
  currency,
  usdToLbpRate,
  compact = false,
}: {
  currency: string;
  usdToLbpRate: number;
  compact?: boolean;
}) {
  const [rate, setRate] = useState(String(usdToLbpRate));
  const [pending, startTransition] = useTransition();
  const active = currency === "LBP" ? "LBP" : "USD";

  useEffect(() => {
    setRate(String(usdToLbpRate));
  }, [usdToLbpRate]);

  function choose(next: "USD" | "LBP") {
    const fd = new FormData();
    fd.set("currency", next);
    startTransition(async () => {
      await setDisplayCurrencyAction(fd);
    });
  }

  function saveRate(formData: FormData) {
    startTransition(async () => {
      await setUsdToLbpRateAction(formData);
    });
  }

  return (
    <div className={cn("space-y-2", compact && "space-y-1.5")}>
      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#777]">
        Currency
      </p>
      <div className="grid grid-cols-2 gap-1">
        {(["USD", "LBP"] as const).map((code) => (
          <button
            key={code}
            type="button"
            disabled={pending}
            onClick={() => choose(code)}
            className={cn(
              "h-7 rounded text-[11px] font-semibold transition-colors duration-150",
              active === code
                ? "bg-[var(--sc-yellow)] text-[var(--sc-black)]"
                : "bg-[#1a1a1a] text-[#b3b3b3] hover:text-white",
            )}
          >
            {code}
          </button>
        ))}
      </div>
      <form action={saveRate} className="space-y-1">
        <label className="block text-[10px] text-[#777]" htmlFor="usdToLbpRate">
          LBP per 1 USD
        </label>
        <div className="flex gap-1">
          <Input
            id="usdToLbpRate"
            name="usdToLbpRate"
            type="number"
            min={1}
            step={1}
            value={rate}
            onChange={(e) => setRate(e.target.value)}
            className="h-7 border-[#333] bg-[#111] px-2 text-[11px] text-white"
          />
          <Button
            type="submit"
            disabled={pending}
            size="sm"
            className="h-7 gap-1 bg-[var(--sc-yellow)] px-2 text-[11px] font-semibold text-[var(--sc-black)] hover:bg-[var(--sc-yellow-hover)]"
          >
            <FaIcon icon={faCheck} className="size-3" />
            {pending ? "…" : "Set"}
          </Button>
        </div>
      </form>
    </div>
  );
}
