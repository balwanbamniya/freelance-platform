import { type ComponentPropsWithoutRef, useId } from "react";
import { cn } from "../lib/utils";

export type ProgressProps = Omit<ComponentPropsWithoutRef<"progress">, "children"> & {
  label: string;
};

export function Progress({ className, id, label, max = 100, value, ...props }: ProgressProps) {
  const generatedId = useId();
  const labelId = `${id ?? generatedId}-label`;

  return (
    <div className="grid gap-1">
      <span className="text-sm font-medium text-slate-700" id={labelId}>
        {label}
      </span>
      <progress
        aria-labelledby={labelId}
        className={cn("h-2 w-full overflow-hidden rounded-full accent-blue-700", className)}
        id={id}
        max={max}
        value={value}
        {...props}
      />
    </div>
  );
}
