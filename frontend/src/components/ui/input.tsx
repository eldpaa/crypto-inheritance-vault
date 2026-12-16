import * as React from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          "flex h-10 w-full rounded-xl border border-[#DDD8CC] bg-white px-3.5 py-2 text-sm text-[#1C1B18] transition-[border-color,box-shadow] duration-150 placeholder:text-[#A39E93] focus-visible:border-[#1C1B18] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#1C1B18]/10 disabled:cursor-not-allowed disabled:opacity-50",
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";

export { Input };
