import { cva, type VariantProps } from "class-variance-authority";
import { type ComponentPropsWithoutRef, forwardRef } from "react";
import { cn } from "../lib/utils";

const cardVariants = cva("text-card-foreground", {
  variants: {
    variant: {
      /** Hero/marketing panel — generous padding, soft corners. For narrative surfaces (apps/start). */
      default: "rounded-lg border border-border bg-card p-6",
      /** Dense ledger row — minimal chrome, bottom-border divider. For operational lists (apps/client). */
      row: "border-b border-border bg-card px-4 py-3 last:border-0",
    },
  },
  defaultVariants: {
    variant: "default",
  },
});

export type CardProps = ComponentPropsWithoutRef<"div"> & VariantProps<typeof cardVariants>;

export const Card = forwardRef<HTMLDivElement, CardProps>(
  ({ className, variant, ...props }, ref) => (
    <div className={cn(cardVariants({ variant }), className)} ref={ref} {...props} />
  ),
);
Card.displayName = "Card";

export const CardHeader = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<"div">>(
  ({ className, ...props }, ref) => (
    <div className={cn("mb-4 flex flex-col gap-1", className)} ref={ref} {...props} />
  ),
);
CardHeader.displayName = "CardHeader";

export const CardTitle = forwardRef<HTMLHeadingElement, ComponentPropsWithoutRef<"h3">>(
  ({ className, ...props }, ref) => (
    <h3
      className={cn("font-serif text-lg font-semibold text-card-foreground", className)}
      ref={ref}
      {...props}
    />
  ),
);
CardTitle.displayName = "CardTitle";

export const CardContent = forwardRef<HTMLDivElement, ComponentPropsWithoutRef<"div">>(
  ({ className, ...props }, ref) => (
    <div className={cn("flex flex-col gap-4", className)} ref={ref} {...props} />
  ),
);
CardContent.displayName = "CardContent";
