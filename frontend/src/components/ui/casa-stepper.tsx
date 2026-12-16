import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

export interface CasaStepItem<T extends string> {
  id: T;
  num: string;
  title: string;
  subtitle: string;
}

interface CasaStepperProps<T extends string> {
  steps: CasaStepItem<T>[];
  activeId: T;
  onChange: (id: T) => void;
  layoutId: string;
  className?: string;
}

/**
 * Casa-style 3-step horizontal navigation with weighted Apple spring progress underline.
 */
export function CasaStepper<T extends string>({
  steps,
  activeId,
  onChange,
  layoutId,
  className,
}: CasaStepperProps<T>) {
  const shouldReduceMotion = useReducedMotion();

  return (
    <div
      role="tablist"
      className={cn(
        "grid grid-cols-3 border-b border-[#E5E0D5]",
        className
      )}
    >
      {steps.map((step) => {
        const isActive = step.id === activeId;
        return (
          <button
            key={step.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(step.id)}
            className="group relative flex flex-col items-start px-2 pb-4 pt-1 text-left transition-colors duration-200 cursor-pointer focus-visible:outline-none sm:px-3"
          >
            <div className="flex items-baseline gap-2">
              <span
                className={cn(
                  "font-mono text-xs transition-colors duration-200",
                  isActive
                    ? "font-semibold text-[#156E66]"
                    : "text-[#666157] group-hover:text-[#1C1B18]"
                )}
              >
                {step.num}
              </span>
              <span
                className={cn(
                  "text-xs font-medium tracking-tight transition-colors duration-200 sm:text-sm",
                  isActive
                    ? "text-[#1C1B18]"
                    : "text-[#5F5A50] group-hover:text-[#1C1B18]"
                )}
              >
                {step.title}
              </span>
            </div>
            <p className="mt-1 hidden text-xs leading-snug text-[#666157] sm:block">
              {step.subtitle}
            </p>

            {isActive && (
              <motion.span
                layoutId={layoutId}
                transition={
                  shouldReduceMotion
                    ? { duration: 0 }
                    : { type: "spring", stiffness: 280, damping: 32, mass: 1 }
                }
                className="pointer-events-none absolute -bottom-[1px] left-0 right-0 h-[2px] rounded-full bg-[#156E66]"
              />
            )}
          </button>
        );
      })}
    </div>
  );
}
