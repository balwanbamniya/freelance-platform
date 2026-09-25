import { type ReactNode, useId } from "react";
import { cn } from "../lib/utils";

export type EmptyStateProps = {
  title: string;
  description: string;
  action?: ReactNode;
  className?: string;
};

export function EmptyState({ action, className, description, title }: EmptyStateProps) {
  const titleId = useId();

  return (
    <section
      aria-labelledby={titleId}
      className={cn(
        "grid justify-items-start gap-3 rounded-lg border border-dashed border-border p-6",
        className,
      )}
    >
      <div>
        <h2 className="font-serif text-lg font-semibold text-foreground" id={titleId}>
          {title}
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">{description}</p>
      </div>
      {action}
    </section>
  );
}
