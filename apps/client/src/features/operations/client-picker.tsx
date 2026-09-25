import { Button, Input } from "@clientflow/ui";
import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { ownerClientProjects, ownerClients, ownerKeys } from "./owner-api";

export type PickedClient = { id: string; name: string };

export function ClientPicker({
  idPrefix = "project",
  onChange,
  workspaceId,
}: {
  idPrefix?: string;
  onChange?: (client: PickedClient | null) => void;
  workspaceId: string;
}) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<PickedClient | null>(null);
  const clients = useInfiniteQuery({
    queryKey: [...ownerKeys.clientsBase(workspaceId), "picker", search],
    queryFn: ({ pageParam }) =>
      ownerClients(
        workspaceId,
        { status: "ACTIVE", ...(search.trim().length >= 2 ? { search: search.trim() } : {}) },
        pageParam,
      ),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: Boolean(workspaceId),
  });
  const options = clients.data?.pages.flatMap((page) => page.items) ?? [];
  const selectedVisible = selected && options.some((client) => client.id === selected.id);
  return (
    <div>
      <label htmlFor={`${idPrefix}-client-search`}>Find by name</label>
      <Input
        id={`${idPrefix}-client-search`}
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <label htmlFor={`${idPrefix}-client`}>Client</label>
      <select
        id={`${idPrefix}-client`}
        name="clientId"
        required
        value={selected?.id ?? ""}
        onChange={(event) => {
          const match = options.find((client) => client.id === event.target.value);
          const next = match ? { id: match.id, name: match.name } : null;
          setSelected(next);
          onChange?.(next);
        }}
      >
        <option value="">Choose client</option>
        {selected && !selectedVisible ? <option value={selected.id}>{selected.name}</option> : null}
        {options.map((client) => (
          <option key={client.id} value={client.id}>
            {client.name}
          </option>
        ))}
      </select>
      {clients.isError ? <p role="alert">Unable to load clients.</p> : null}
      {clients.hasNextPage ? (
        <Button
          type="button"
          variant="outline"
          disabled={clients.isFetchingNextPage}
          onClick={() => clients.fetchNextPage()}
        >
          More clients
        </Button>
      ) : null}
    </div>
  );
}

export function ClientProjectSelect({
  clientId,
  id,
  onChange,
  value,
  workspaceId,
}: {
  clientId: string;
  id: string;
  onChange: (projectId: string) => void;
  value: string;
  workspaceId: string;
}) {
  const projects = useQuery({
    queryKey: [...ownerKeys.projectsBase(workspaceId), "for-client", clientId],
    queryFn: () => ownerClientProjects(workspaceId, clientId),
    enabled: Boolean(workspaceId && clientId),
  });
  const items = projects.data?.items ?? [];
  return (
    <>
      <label htmlFor={id}>Project</label>
      <select
        disabled={!clientId || projects.isPending}
        id={id}
        onChange={(event) => onChange(event.target.value)}
        required
        value={value}
      >
        <option value="">
          {!clientId
            ? "Choose a client first"
            : projects.isPending
              ? "Loading projects…"
              : items.length
                ? "Choose project"
                : "This client has no projects"}
        </option>
        {items.map((project) => (
          <option key={project.id} value={project.id}>
            {project.name} · {project.status}
          </option>
        ))}
      </select>
      {projects.isError ? <p role="alert">{projects.error.message}</p> : null}
    </>
  );
}
