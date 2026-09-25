import { type ComponentPropsWithoutRef, forwardRef } from "react";
import { cn } from "../lib/utils";

export type LabelProps = ComponentPropsWithoutRef<"label">;

export const Label = forwardRef<HTMLLabelElement, LabelProps>(({ className, ...props }, ref) => (
  // biome-ignore lint/a11y/noLabelWithoutControl: reusable primitive — callers supply htmlFor/children
  <label className={cn("text-sm font-medium text-foreground", className)} ref={ref} {...props} />
));

Label.displayName = "Label";
