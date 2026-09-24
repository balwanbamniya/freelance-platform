import type { ComponentPropsWithoutRef } from "react";
import { cn } from "../lib/utils";

export type SkeletonProps = ComponentPropsWithoutRef<"div">;

/**
 * Purely visual loading placeholder. Pair it with a `role="status"` /
 * `aria-live` announcement elsewhere on the page — this component carries
 * no accessible semantics of its own.
 */
export function Skeleton({ className, ...props }: SkeletonProps) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-md bg-muted-foreground/20 motion-reduce:animate-none",
        className,
      )}
      {...props}
    />
  );
}
