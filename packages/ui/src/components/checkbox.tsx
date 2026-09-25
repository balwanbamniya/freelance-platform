import { type ComponentPropsWithRef, forwardRef } from "react";
import { cn } from "../lib/utils";

export type CheckboxProps = Omit<ComponentPropsWithRef<"input">, "type">;

export const Checkbox = forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, ...props }, ref) => (
    <input
      className={cn(
        "size-4 rounded border-input text-foreground accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      ref={ref}
      type="checkbox"
      {...props}
    />
  ),
);

Checkbox.displayName = "Checkbox";
