import { setModeAction } from "@/lib/actions";
import { NativeSubmitButton } from "@/components/submit-button";
import type { AppMode } from "@/data/context";

export function ModeSwitch({
  mode,
  locked = false,
}: {
  mode: AppMode;
  locked?: boolean;
}) {
  return (
    <div className="space-y-2">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-[#777]">
        Storage
      </p>
      <div className="grid grid-cols-2 gap-1">
        {(["local", "cloud"] as const).map((value) => (
          <form key={value} action={setModeAction}>
            <input type="hidden" name="mode" value={value} />
            <NativeSubmitButton
              disabled={locked || mode === value}
              pendingLabel="Switching…"
              className={
                mode === value
                  ? "h-7 w-full rounded bg-[var(--sc-yellow)] text-[11px] font-semibold text-[var(--sc-black)] transition-colors duration-150"
                  : "h-7 w-full rounded bg-[#1a1a1a] text-[11px] font-semibold text-[#b3b3b3] transition-colors duration-150 hover:text-white disabled:opacity-60"
              }
            >
              {value === "local" ? "Local only" : "Cloud"}
            </NativeSubmitButton>
          </form>
        ))}
      </div>
    </div>
  );
}
