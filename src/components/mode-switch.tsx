import { setModeAction } from "@/lib/actions";
import { NativeSubmitButton } from "@/components/submit-button";
import type { AppMode } from "@/data/context";
import { cn } from "@/lib/utils";

export function ModeSwitch({
  mode,
  locked = false,
}: {
  mode: AppMode;
  locked?: boolean;
}) {
  return (
    <div role="group" aria-label="Storage mode" className="flex gap-2">
      {(["local", "cloud"] as const).map((value) => (
        <form key={value} action={setModeAction}>
          <input type="hidden" name="mode" value={value} />
          <NativeSubmitButton
            disabled={locked || mode === value}
            aria-pressed={mode === value}
            pendingLabel="Switching…"
            className={cn(
              "h-10 rounded-lg border px-4 text-sm font-semibold max-sm:h-11",
              mode === value
                ? "border-ink bg-ink text-surface"
                : "border-line bg-surface hover:bg-neutral-tint disabled:opacity-60",
            )}
          >
            {value === "local" ? "Local only" : "Cloud"}
          </NativeSubmitButton>
        </form>
      ))}
    </div>
  );
}
