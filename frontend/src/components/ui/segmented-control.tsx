import * as Tabs from "@radix-ui/react-tabs";
import { motion, useReducedMotion } from "framer-motion";
import { cn } from "@/lib/utils";

export interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

interface SegmentedControlProps<T extends string> {
  options: SegmentedOption<T>[];
  value: T;
  onChange?: (value: T) => void;
  layoutId: string;
  size?: "sm" | "md";
  radixTabs?: boolean;
  className?: string;
}

export function SegmentedControl<T extends string>({
  options,
  value,
  onChange,
  layoutId,
  size = "md",
  radixTabs = false,
  className,
}: SegmentedControlProps<T>) {
  const shouldReduceMotion = useReducedMotion();

  const containerClassName = cn(
    "relative inline-flex max-w-full items-center overflow-x-auto rounded-full border border-[#E5E0D5] bg-[#EFECE5]/80 p-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
    className
  );

  const getItemClassName = (active: boolean) =>
    cn(
      "relative z-10 inline-flex shrink-0 items-center justify-center rounded-full font-medium transition-[transform,color] duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-pointer active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]/15",
      size === "sm" ? "h-7 px-2.5 text-xs sm:px-3" : "h-8 px-4 text-xs sm:text-[13px]",
      active ? "text-[#1C1B18]" : "text-[#5F5A50] hover:text-[#1C1B18]"
    );

  const renderContent = (opt: SegmentedOption<T>, active: boolean) => (
    <>
      {active && (
        <motion.span
          layoutId={layoutId}
          transition={
            shouldReduceMotion
              ? { duration: 0 }
              : { type: "spring", stiffness: 320, damping: 30, mass: 0.9 }
          }
          className="absolute inset-0 -z-10 rounded-full bg-white shadow-[0_1px_4px_rgba(28,27,24,0.08)]"
        />
      )}
      <span className="whitespace-nowrap">{opt.label}</span>
    </>
  );

  if (radixTabs) {
    return (
      <Tabs.List className={containerClassName}>
        {options.map((opt) => {
          const active = opt.value === value;
          return (
            <Tabs.Trigger
              key={opt.value}
              value={opt.value}
              className={getItemClassName(active)}
            >
              {renderContent(opt, active)}
            </Tabs.Trigger>
          );
        })}
      </Tabs.List>
    );
  }

  return (
    <div role="tablist" className={containerClassName}>
      {options.map((opt) => {
        const active = opt.value === value;
        return (
          <button
            key={opt.value}
            type="button"
            role="tab"
            aria-selected={active}
            onClick={() => onChange?.(opt.value)}
            className={getItemClassName(active)}
          >
            {renderContent(opt, active)}
          </button>
        );
      })}
    </div>
  );
}
