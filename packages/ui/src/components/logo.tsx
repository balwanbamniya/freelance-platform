import type { ComponentPropsWithoutRef } from "react";
import { cn } from "../lib/utils";

export type LogoProps = ComponentPropsWithoutRef<"span">;

export function Logo({ className, ...props }: LogoProps) {
  return (
    <span
      className={cn("inline-flex items-center gap-2 font-bold tracking-tight", className)}
      {...props}
    >
      <span
        aria-hidden="true"
        className="grid size-6 place-items-center rounded-md bg-blue-600 text-xs text-white"
      >
        C
      </span>
      ClientFlow
    </span>
  );
}
