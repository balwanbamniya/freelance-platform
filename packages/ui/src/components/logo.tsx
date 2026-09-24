import type { ComponentPropsWithoutRef } from "react";
import { cn } from "../lib/utils";

export type LogoProps = ComponentPropsWithoutRef<"span">;

export function Logo({ className, ...props }: LogoProps) {
  return (
    <span
      className={cn("inline-flex items-center gap-2 font-bold tracking-tight", className)}
      {...props}
    >
      <svg
        aria-hidden="true"
        className="size-6 shrink-0 rounded-md bg-blue-600 p-1 text-white"
        fill="none"
        viewBox="0 0 24 24"
      >
        <path
          d="M7 6l6 6-6 6"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2.5"
        />
        <path
          d="M13 6l6 6-6 6"
          opacity="0.55"
          stroke="currentColor"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="2.5"
        />
      </svg>
      ClientFlow
    </span>
  );
}
