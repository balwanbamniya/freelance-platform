import { type ComponentPropsWithRef, forwardRef } from "react";
import { cn } from "../lib/utils";

export type RadioProps = Omit<ComponentPropsWithRef<"input">, "type">;

/**
 * A single native radio input. Grouping is the standard HTML `name`
 * attribute — no compound RadioGroup/context wrapper is needed for that.
 */
export const Radio = forwardRef<HTMLInputElement, RadioProps>(({ className, ...props }, ref) => (
  <input
    className={cn(
      "size-4 border-input text-foreground accent-primary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:cursor-not-allowed disabled:opacity-50",
      className,
    )}
    ref={ref}
    type="radio"
    {...props}
  />
));

Radio.displayName = "Radio";
