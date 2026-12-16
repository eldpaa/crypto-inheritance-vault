import * as React from "react";
import { Slot } from "@radix-ui/react-slot";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-full text-sm font-medium transition-[transform,background-color,border-color,color,opacity,box-shadow] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] active:scale-[0.97] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]/20 disabled:pointer-events-none disabled:opacity-45 cursor-pointer",
  {
    variants: {
      variant: {
        primary:
          "bg-[#1C1B18] text-[#F5F3EE] shadow-[0_2px_10px_rgba(28,27,24,0.12)] hover:bg-[#312F2A]",
        jade:
          "bg-[#156E66] text-white shadow-[0_2px_10px_rgba(21,110,102,0.18)] hover:bg-[#115B54]",
        outline:
          "border border-[#DDD8CC] bg-white text-[#1C1B18] hover:bg-[#FAF8F4] hover:border-[#CFC9BB]",
        ghost:
          "bg-transparent text-[#57534A] hover:bg-[#EFECE5]/80 hover:text-[#1C1B18]",
        destructive:
          "border border-rose-700/20 bg-rose-50 text-rose-800 hover:bg-rose-100/80",
      },
      size: {
        default: "h-10 px-5 text-xs font-semibold tracking-wide",
        sm: "h-8 px-3.5 text-xs font-medium",
        lg: "h-11 px-6 text-sm font-medium",
        icon: "h-9 w-9 p-0",
      },
    },
    defaultVariants: {
      variant: "primary",
      size: "default",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button";
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = "Button";

export { Button, buttonVariants };
