import type { ComponentPropsWithoutRef } from "react";
import { cn } from "../lib/utils";

export type AvatarProps = Omit<ComponentPropsWithoutRef<"img">, "alt"> & {
  alt: string;
  fallback?: string;
};

export function Avatar({ alt, className, fallback, src, ...props }: AvatarProps) {
  const initials =
    fallback ??
    alt
      .split(/\s+/)
      .map((part) => part[0])
      .join("")
      .slice(0, 2)
      .toUpperCase();

  if (src) {
    return (
      <img
        alt={alt}
        className={cn("size-10 rounded-full object-cover", className)}
        src={src}
        {...props}
      />
    );
  }

  return (
    <span
      aria-label={alt}
      className={cn(
        "inline-flex size-10 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-secondary-foreground",
        className,
      )}
      role="img"
    >
      {initials}
    </span>
  );
}
