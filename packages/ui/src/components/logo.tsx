import type { ComponentPropsWithoutRef } from "react";
import { cn } from "../lib/utils";

export type LogoProps = ComponentPropsWithoutRef<"span">;

export function Logo({ className, ...props }: LogoProps) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-2 font-serif text-lg font-semibold tracking-tight text-foreground",
        className,
      )}
      {...props}
    >
      <svg
        aria-hidden="true"
        className="size-6 shrink-0 rounded-full border-[1.5px] border-primary p-0.5 text-primary"
        fill="none"
        viewBox="0 0 24 24"
      >
        <path
          d="M8 12.5 10.8 15.5 16.5 9"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2"
        />
      </svg>
      ClientFlow
    </span>
  );
}
