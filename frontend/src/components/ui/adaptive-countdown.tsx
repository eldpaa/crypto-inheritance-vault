import NumberFlow from "@number-flow/react";
import { useLanguage } from "@/providers";

interface AdaptiveCountdownProps {
  totalSeconds: number;
  className?: string;
}

/**
 * Calm Adaptive Countdown powered by NumberFlow:
 * - >= 24 hours: shows serene "Days · Hours" (zero frantic ticking seconds)
 * - 1h to 24h: shows "Hours · Mins"
 * - < 1 hour (e.g. final hour or Testnet 2-minute demo): smooth odometer "Mins · Secs"
 */
export function AdaptiveCountdown({
  totalSeconds,
  className = "",
}: AdaptiveCountdownProps) {
  const { lang } = useLanguage();
  const s = Math.max(0, Math.floor(totalSeconds));

  const days = Math.floor(s / 86400);
  const hours = Math.floor((s % 86400) / 3600);
  const mins = Math.floor((s % 3600) / 60);
  const secs = s % 60;

  const isId = lang === "id";

  if (s >= 86400) {
    return (
      <div className={`inline-flex items-baseline gap-2.5 font-mono tabular-nums ${className}`}>
        <span className="inline-flex items-baseline gap-1">
          <NumberFlow value={days} className="text-xl font-semibold text-[#1C1B18]" />
          <span className="text-xs font-normal text-[#787368]">
            {isId ? "Hari" : days === 1 ? "Day" : "Days"}
          </span>
        </span>
        <span className="text-[#CFC9BB]">·</span>
        <span className="inline-flex items-baseline gap-1">
          <NumberFlow value={hours} className="text-xl font-semibold text-[#1C1B18]" />
          <span className="text-xs font-normal text-[#787368]">
            {isId ? "Jam" : hours === 1 ? "Hr" : "Hrs"}
          </span>
        </span>
      </div>
    );
  }

  if (s >= 3600) {
    return (
      <div className={`inline-flex items-baseline gap-2.5 font-mono tabular-nums ${className}`}>
        <span className="inline-flex items-baseline gap-1">
          <NumberFlow value={hours} className="text-xl font-semibold text-[#1C1B18]" />
          <span className="text-xs font-normal text-[#787368]">
            {isId ? "Jam" : "Hrs"}
          </span>
        </span>
        <span className="text-[#CFC9BB]">·</span>
        <span className="inline-flex items-baseline gap-1">
          <NumberFlow
            value={mins}
            format={{ minimumIntegerDigits: 2 }}
            className="text-xl font-semibold text-[#1C1B18]"
          />
          <span className="text-xs font-normal text-[#787368]">
            {isId ? "Mnt" : "Min"}
          </span>
        </span>
      </div>
    );
  }

  return (
    <div className={`inline-flex items-baseline gap-2 font-mono tabular-nums ${className}`}>
      <span className="inline-flex items-baseline gap-1">
        <NumberFlow
          value={mins}
          format={{ minimumIntegerDigits: 2 }}
          className="text-xl font-semibold text-[#1C1B18]"
        />
        <span className="text-xs font-normal text-[#787368]">m</span>
      </span>
      <span className="text-[#CFC9BB]">:</span>
      <span className="inline-flex items-baseline gap-1">
        <NumberFlow
          value={secs}
          format={{ minimumIntegerDigits: 2 }}
          className="text-xl font-semibold text-[#1C1B18]"
        />
        <span className="text-xs font-normal text-[#787368]">s</span>
      </span>
    </div>
  );
}

interface RadialCountdownRingProps {
  progress: number; // 0 to 1
  value: number;
  unitLabel: string;
  staticLabel?: string;
  strokeColor: string;
  size?: number;
}

export function RadialCountdownRing({
  progress,
  value,
  unitLabel,
  staticLabel,
  strokeColor,
  size = 116,
}: RadialCountdownRingProps) {
  const clamped = Math.max(0.04, Math.min(1, progress));
  const strokeWidth = 5;
  const radius = (size - strokeWidth * 2) / 2;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - clamped);

  return (
    <div
      className="relative flex shrink-0 items-center justify-center"
      style={{ width: size, height: size }}
    >
      <svg
        width={size}
        height={size}
        viewBox={`0 0 ${size} ${size}`}
        className="-rotate-90"
      >
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke="#ECE8DF"
          strokeWidth={strokeWidth}
        />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          stroke={strokeColor}
          strokeWidth={strokeWidth}
          strokeLinecap="round"
          strokeDasharray={circumference}
          strokeDashoffset={dashOffset}
          style={{
            transition:
              "stroke-dashoffset 520ms cubic-bezier(0.22, 1, 0.36, 1), stroke 250ms ease",
          }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
        {staticLabel ? (
          <span className="font-mono text-base font-semibold leading-none tracking-tight text-[#1C1B18]">
            {staticLabel}
          </span>
        ) : (
          <NumberFlow
            value={value}
            className="font-mono text-2xl font-semibold leading-none tracking-tight text-[#1C1B18] tabular-nums"
          />
        )}
        <span className="mt-1 text-[10px] font-medium uppercase tracking-wider text-[#787368]">
          {unitLabel}
        </span>
      </div>
    </div>
  );
}
