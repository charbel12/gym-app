"use client";

import { useState } from "react";
import { faCheck, faScaleBalanced } from "@fortawesome/free-solid-svg-icons";
import { FaIcon } from "@/components/fa-icon";
import { FormError } from "@/components/form-fields";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useAction } from "@/components/use-action";
import { closeDayAction } from "@/lib/actions";
import { formatLbp, formatUsd, needsNote } from "@/lib/closing";
import { parseTendered, tenderedInput } from "@/lib/tender";

/** The count is entered first; only then is the difference shown. */
export function CloseDayForm({
  date,
  openingUsdCents,
  openingLbp,
  movedUsdCents,
  movedLbp,
  rate,
  waiting,
}: {
  date: string;
  openingUsdCents: number;
  openingLbp: number;
  movedUsdCents: number;
  movedLbp: number;
  rate: number;
  /** Changes not yet sent to the cloud. */
  waiting: number;
}) {
  const [values, setValues] = useState({
    openingUsd: tenderedInput(openingUsdCents, "USD"),
    openingLbp: tenderedInput(openingLbp, "LBP"),
    countedUsd: "",
    countedLbp: "",
  });
  const [compared, setCompared] = useState(false);
  const { error, pending, onSubmit } = useAction(closeDayAction, {
    success: "Day closed",
  });

  const openUsd = parseTendered(values.openingUsd, "USD");
  const openLbp = parseTendered(values.openingLbp, "LBP");
  const usd = parseTendered(values.countedUsd, "USD");
  const lbp = parseTendered(values.countedLbp, "LBP");
  const ready =
    openUsd !== null && openLbp !== null && usd !== null && lbp !== null;
  const expectedUsd = (openUsd ?? 0) + movedUsdCents;
  const expectedLbp = (openLbp ?? 0) + movedLbp;
  const usdOff = (usd ?? 0) - expectedUsd;
  const lbpOff = (lbp ?? 0) - expectedLbp;
  const required = needsNote(usdOff, lbpOff, rate);

  const field = (name: keyof typeof values, label: string) => (
    <div className="space-y-1">
      <Label htmlFor={name}>{label}</Label>
      <Input
        id={name}
        name={name}
        inputMode="decimal"
        required
        readOnly={compared}
        value={values[name]}
        onChange={(e) => setValues((v) => ({ ...v, [name]: e.target.value }))}
      />
    </div>
  );

  return (
    <form
      onSubmit={(event) => {
        if (compared) return onSubmit(event);
        event.preventDefault();
        if (ready) setCompared(true);
      }}
      onReset={(event) => event.preventDefault()}
      className="space-y-3"
    >
      <input type="hidden" name="date" value={date} />
      <div className="grid grid-cols-2 gap-3">
        {field("openingUsd", "Opening USD")}
        {field("openingLbp", "Opening LBP")}
        {field("countedUsd", "Counted USD")}
        {field("countedLbp", "Counted LBP")}
      </div>
      {compared ? (
        <>
          <table className="w-full text-sm tabular-nums">
            <thead className="text-xs text-subtle">
              <tr>
                <th className="text-start font-medium">Drawer</th>
                <th className="text-end font-medium">Expected</th>
                <th className="text-end font-medium">Difference</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>USD</td>
                <td className="text-end">{formatUsd(expectedUsd)}</td>
                <td
                  className={`text-end font-semibold ${usdOff ? "text-danger" : "text-success"}`}
                >
                  {formatUsd(usdOff)}
                </td>
              </tr>
              <tr>
                <td>LBP</td>
                <td className="text-end">{formatLbp(expectedLbp)}</td>
                <td
                  className={`text-end font-semibold ${lbpOff ? "text-danger" : "text-success"}`}
                >
                  {formatLbp(lbpOff)}
                </td>
              </tr>
            </tbody>
          </table>
          <div className="space-y-1">
            <Label htmlFor="note">
              {required ? "Note (required: explain the difference)" : "Note"}
            </Label>
            <Textarea id="note" name="note" rows={2} required={required} />
          </div>
          {waiting ? (
            <p className="rounded-lg bg-warning-tint p-2 text-sm text-warning">
              {waiting} change{waiting === 1 ? " is" : "s are"} still waiting to
              sync. Sync first if you can.
            </p>
          ) : null}
        </>
      ) : null}
      <FormError>{error}</FormError>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" disabled={!ready || pending}>
          <FaIcon icon={compared ? faCheck : faScaleBalanced} />
          {compared ? "Close day" : "Show difference"}
        </Button>
        {compared ? (
          <Button
            type="button"
            variant="secondary"
            onClick={() => setCompared(false)}
          >
            Count again
          </Button>
        ) : null}
      </div>
    </form>
  );
}
