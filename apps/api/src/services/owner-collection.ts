export type CollectionFilters = {
  search?: string | undefined;
  createdFrom?: string | undefined;
  createdTo?: string | undefined;
};

export function literalSearchPattern(search: string) {
  return `%${search.toLowerCase().replaceAll("!", "!!").replaceAll("%", "!%").replaceAll("_", "!_")}%`;
}

export function appendCreatedDateFilters(
  column: string,
  filters: CollectionFilters,
  clauses: string[],
  bindings: unknown[],
) {
  if (filters.createdFrom) {
    clauses.push(`${column} >= ?`);
    bindings.push(Date.parse(`${filters.createdFrom}T00:00:00Z`));
  }
  if (filters.createdTo) {
    clauses.push(`${column} < ?`);
    bindings.push(Date.parse(`${filters.createdTo}T00:00:00Z`));
  }
}
