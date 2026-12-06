import * as React from "react";
import { cn } from "@/lib/utils";

export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {
  hasError?: boolean;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = "text", hasError = false, ...props }, ref) => {
    return (
      <input
        type={type}
        ref={ref}
        aria-invalid={hasError || undefined}
        className={cn(
          "flex min-h-10 w-full rounded-[var(--radius-control)] border bg-surface px-3 py-2 text-sm text-text placeholder:text-text-muted transition-colors duration-[var(--motion-duration)] ease-[var(--motion-easing)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:bg-surface-muted disabled:opacity-60",
          hasError ? "border-danger" : "border-border",
          className
        )}
        {...props}
      />
    );
  }
);
Input.displayName = "Input";
