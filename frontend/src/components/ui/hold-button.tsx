import * as React from "react";
import { ShieldAlert } from "lucide-react";
import { cn } from "@/lib/utils";

interface HoldButtonProps {
  label: string;
  onComplete: () => void;
  disabled?: boolean;
  className?: string;
}

/**
 * Emil Kowalski Hold-to-Confirm pattern:
 * Sweeps clip-path over 2000ms linearly while pressed; snaps back in 200ms ease-out on early release.
 */
export function HoldButton({
  label,
  onComplete,
  disabled = false,
  className,
}: HoldButtonProps) {
  const [holding, setHolding] = React.useState(false);
  const timerRef = React.useRef<number | null>(null);

  const cancelHold = React.useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    setHolding(false);
  }, []);

  const startHold = React.useCallback(() => {
    if (disabled || holding) return;
    setHolding(true);
    timerRef.current = window.setTimeout(() => {
      timerRef.current = null;
      setHolding(false);
      onComplete();
    }, 2000);
  }, [disabled, holding, onComplete]);

  React.useEffect(() => cancelHold, [cancelHold]);

  return (
    <button
      type="button"
      disabled={disabled}
      data-holding={holding}
      onPointerDown={startHold}
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      onKeyDown={(e) => {
        if ((e.key === " " || e.key === "Enter") && !e.repeat) {
          e.preventDefault();
          startHold();
        }
      }}
      onKeyUp={(e) => {
        if (e.key === " " || e.key === "Enter") {
          cancelHold();
        }
      }}
      className={cn(
        "hold-confirm-btn relative flex h-11 w-full items-center justify-center gap-2 overflow-hidden rounded-full border border-rose-700/25 bg-rose-50 px-5 text-xs font-semibold tracking-wide text-rose-800 transition-[transform,background-color,border-color,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] hover:bg-rose-100/70 active:scale-[0.97] disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none",
        className
      )}
    >
      <span
        aria-hidden="true"
        className="hold-confirm-overlay pointer-events-none absolute inset-0 z-10 bg-rose-700"
      />
      <ShieldAlert className="relative z-0 size-4 stroke-[1.5]" />
      <span className="relative z-0">{label}</span>
      <span
        aria-hidden="true"
        className="hold-confirm-overlay pointer-events-none absolute inset-0 z-20 flex items-center justify-center gap-2 text-white"
      >
        <ShieldAlert className="size-4 stroke-[1.5]" />
        <span>{label}</span>
      </span>
    </button>
  );
}
