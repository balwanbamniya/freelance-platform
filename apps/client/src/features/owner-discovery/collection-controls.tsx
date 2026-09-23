import { Button, Input } from "@clientflow/ui";
import { useState } from "react";

export type OwnerFilters = {
  search?: string;
  status?: string;
  createdFrom?: string;
  createdTo?: string;
};

export function useCollectionControls() {
  const [filters, setFilters] = useState<OwnerFilters>({});
  const [cursors, setCursors] = useState<(string | undefined)[]>([undefined]);
  return {
    filters,
    cursor: cursors.at(-1),
    page: cursors.length,
    apply: (next: OwnerFilters) => {
      setFilters(next);
      setCursors([undefined]);
    },
    previous: () => setCursors((value) => value.slice(0, -1)),
    next: (cursor: string) => setCursors((value) => [...value, cursor]),
  };
}

export function CollectionFiltersForm({
  filters,
  onApply,
  statuses,
  label,
}: {
  filters: OwnerFilters;
  onApply: (filters: OwnerFilters) => void;
  statuses: readonly string[];
  label: string;
}) {
  return (
    <form
      aria-label={`${label} filters`}
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        const search = String(data.get("search") ?? "").trim();
        const status = String(data.get("status") ?? "");
        const createdFrom = String(data.get("createdFrom") ?? "");
        const createdTo = String(data.get("createdTo") ?? "");
        onApply({
          ...(search ? { search } : {}),
          ...(status ? { status } : {}),
          ...(createdFrom ? { createdFrom } : {}),
          ...(createdTo ? { createdTo } : {}),
        });
      }}
    >
      <label htmlFor="collection-search">Search {label.toLowerCase()}</label>
      <Input
        id="collection-search"
        name="search"
        minLength={2}
        maxLength={80}
        defaultValue={filters.search ?? ""}
      />
      <label htmlFor="collection-status">Status</label>
      <select id="collection-status" name="status" defaultValue={filters.status ?? ""}>
        <option value="">All statuses</option>
        {statuses.map((status) => (
          <option key={status} value={status}>
            {status.replaceAll("_", " ")}
          </option>
        ))}
      </select>
      <label htmlFor="collection-created-from">Created from</label>
      <Input
        id="collection-created-from"
        name="createdFrom"
        type="date"
        defaultValue={filters.createdFrom ?? ""}
      />
      <label htmlFor="collection-created-to">Created before</label>
      <Input
        id="collection-created-to"
        name="createdTo"
        type="date"
        defaultValue={filters.createdTo ?? ""}
      />
      <Button type="submit">Apply filters</Button>
      <Button
        type="button"
        variant="outline"
        onClick={(event) => {
          event.currentTarget.form?.reset();
          onApply({});
        }}
      >
        Clear
      </Button>
    </form>
  );
}

export function CollectionPages({
  label,
  page,
  nextCursor,
  previous,
  next,
}: {
  label: string;
  page: number;
  nextCursor: string | null;
  previous: () => void;
  next: (cursor: string) => void;
}) {
  return (
    <nav className="pagination" aria-label={`${label} pages`}>
      <Button variant="outline" disabled={page === 1} onClick={previous}>
        Previous
      </Button>
      <span>Page {page}</span>
      <Button
        variant="outline"
        disabled={!nextCursor}
        onClick={() => {
          if (nextCursor) next(nextCursor);
        }}
      >
        Next
      </Button>
    </nav>
  );
}
