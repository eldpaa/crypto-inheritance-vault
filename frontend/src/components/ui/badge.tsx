import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap transition-colors",
  {
    variants: {
      variant: {
        neutral: "border-[#E5E0D5] bg-[#FAF8F4] text-[#57534A]",
        active: "border-[#156E66]/20 bg-[#E8F5F1] text-[#156E66]",
        warning: "border-[#B45309]/20 bg-[#FEF3E2] text-[#B45309]",
        claimable: "border-[#1C1B18]/18 bg-[#F2EFE9] text-[#1C1B18]",
        terminated: "border-[#D8D3C8] bg-[#EFECE5] text-[#6F6B62]",
      },
    },
    defaultVariants: {
      variant: "neutral",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
