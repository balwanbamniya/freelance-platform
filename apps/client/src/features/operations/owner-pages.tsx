import { Button, EmptyState, Input } from "@clientflow/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FormEvent } from "react";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { apiClient } from "../../lib/api-client";
import { useSession } from "../auth/auth-query";
import { ClientAccessForm } from "../client-access/client-access-form";
import { OwnerGuard } from "../leads/owner-guard";

type ErrorBody = { error?: { message?: string } };
async function ensure(responsePromise: Promise<any> | any, fallback: string): Promise<any> {
  const response = await responsePromise;
  if (response.ok) return response.json();
  try {
    throw new Error(((await response.json()) as ErrorBody).error?.message ?? fallback);
  } catch (error) {
    throw error instanceof Error ? error : new Error(fallback);
  }
}
const ownerKeys = {
  clients: (workspaceId: string) => ["owner", workspaceId, "clients"] as const,
  projects: (workspaceId: string) => ["owner", workspaceId, "projects"] as const,
  project: (workspaceId: string, projectId: string) =>
    ["owner", workspaceId, "projects", projectId] as const,
};
function workspace() {
  const session = useSession();
  return {
    session,
    workspaceId: session.data?.authenticated ? (session.data.workspaces[0]?.id ?? "") : "",
  };
}

function Clients() {
  const { workspaceId } = workspace();
  const queryClient = useQueryClient();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const clients = useQuery({
    queryKey: ownerKeys.clients(workspaceId),
    queryFn: async () =>
      ensure(
        await apiClient.api.admin.clients.$get({ query: { workspaceId } }),
        "Unable to load clients.",
      ),
    enabled: Boolean(workspaceId),
  });
  const create = useMutation({
    mutationFn: () =>
      ensure(
        apiClient.api.admin.clients.$post({
          json: { workspaceId, name, primaryEmail: email, company: undefined },
        }),
        "Unable to create client.",
      ),
    onSuccess: () => {
      setName("");
      setEmail("");
      return queryClient.invalidateQueries({ queryKey: ownerKeys.clients(workspaceId) });
    },
  });
  if (clients.isPending) return <p role="status">Loading clients…</p>;
  if (clients.isError) return <p role="alert">{clients.error.message}</p>;
  return (
    <section className="admin-stack">
      <h1>Clients</h1>
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          create.mutate();
        }}
      >
        <label htmlFor="client-name">Client name</label>
        <Input
          id="client-name"
          onChange={(event) => setName(event.target.value)}
          required
          value={name}
        />
        <label htmlFor="client-email">Primary email</label>
        <Input
          id="client-email"
          onChange={(event) => setEmail(event.target.value)}
          required
          type="email"
          value={email}
        />
        <Button disabled={create.isPending} type="submit">
          Create client
        </Button>
      </form>
      {clients.data.length ? (
        <ul className="lead-list">
          {clients.data.map((client: any) => (
            <li key={client.id}>
              <Link to={`/admin/clients/${client.id}`}>{client.name}</Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title="No clients yet"
          description="Create a client before creating an engagement."
        />
      )}
    </section>
  );
}
export function OwnerClientsPage() {
  return (
    <OwnerGuard>
      <Clients />
    </OwnerGuard>
  );
}

function Projects() {
  const { workspaceId } = workspace();
  const queryClient = useQueryClient();
  const [clientId, setClientId] = useState("");
  const [name, setName] = useState("");
  const projects = useQuery({
    queryKey: ownerKeys.projects(workspaceId),
    queryFn: async () =>
      ensure(
        await apiClient.api.admin.projects.$get({ query: { workspaceId, limit: "20" } }),
        "Unable to load projects.",
      ),
    enabled: Boolean(workspaceId),
  });
  const clients = useQuery({
    queryKey: ownerKeys.clients(workspaceId),
    queryFn: async () =>
      ensure(
        await apiClient.api.admin.clients.$get({ query: { workspaceId } }),
        "Unable to load clients.",
      ),
    enabled: Boolean(workspaceId),
  });
  const create = useMutation({
    mutationFn: () =>
      ensure(
        apiClient.api.admin.projects.$post({
          json: { workspaceId, clientId, name, description: undefined },
        }),
        "Unable to create project.",
      ),
    onSuccess: () => {
      setName("");
      return queryClient.invalidateQueries({ queryKey: ownerKeys.projects(workspaceId) });
    },
  });
  if (projects.isPending || clients.isPending) return <p role="status">Loading projects…</p>;
  if (projects.isError || clients.isError)
    return <p role="alert">Unable to load project operations.</p>;
  return (
    <section className="admin-stack">
      <h1>Projects</h1>
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          create.mutate();
        }}
      >
        <label htmlFor="project-client">Client</label>
        <select
          id="project-client"
          onChange={(event) => setClientId(event.target.value)}
          required
          value={clientId}
        >
          <option value="">Choose client</option>
          {clients.data.map((client: any) => (
            <option key={client.id} value={client.id}>
              {client.name}
            </option>
          ))}
        </select>
        <label htmlFor="project-name">Project name</label>
        <Input
          id="project-name"
          onChange={(event) => setName(event.target.value)}
          required
          value={name}
        />
        <Button disabled={create.isPending} type="submit">
          Create project
        </Button>
      </form>
      {projects.data.items.length ? (
        <ul className="lead-list">
          {projects.data.items.map((project: any) => (
            <li key={project.id}>
              <Link to={`/admin/projects/${project.id}`}>
                {project.name} · {project.status}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title="No projects yet"
          description="Create an engagement for an active client."
        />
      )}
    </section>
  );
}
export function OwnerProjectsPage() {
  return (
    <OwnerGuard>
      <Projects />
    </OwnerGuard>
  );
}

function ProjectDetail() {
  const { projectId = "" } = useParams();
  const { workspaceId } = workspace();
  const queryClient = useQueryClient();
  const project = useQuery({
    queryKey: ownerKeys.project(workspaceId, projectId),
    queryFn: async () =>
      ensure(
        await apiClient.api.admin.projects[":projectId"].$get({
          param: { projectId },
          query: { workspaceId },
        }),
        "Unable to load project.",
      ),
    enabled: Boolean(workspaceId && projectId),
  });
  const action = useMutation({
    mutationFn: (value: "activate" | "deliver" | "complete") =>
      ensure(
        (apiClient.api.admin.projects[":projectId"][":action"] as any).$post({
          param: { projectId, action: value },
          json: { workspaceId },
        }),
        "Unable to update project.",
      ),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: ownerKeys.project(workspaceId, projectId) }),
  });
  const [milestoneTitle, setMilestoneTitle] = useState("");
  const milestones = useQuery({
    queryKey: [...ownerKeys.project(workspaceId, projectId), "milestones"],
    queryFn: async () =>
      ensure(
        (apiClient.api.admin.projects[":projectId"].milestones as any).$get({
          param: { projectId },
          query: { workspaceId },
        }),
        "Unable to load milestones.",
      ),
    enabled: Boolean(workspaceId && projectId),
  });
  const createMilestone = useMutation({
    mutationFn: () =>
      ensure(
        (apiClient.api.admin.projects[":projectId"].milestones as any).$post({
          param: { projectId },
          json: { workspaceId, title: milestoneTitle, position: milestones.data?.length ?? 0 },
        }),
        "Unable to create milestone.",
      ),
    onSuccess: () => {
      setMilestoneTitle("");
      return Promise.all([
        queryClient.invalidateQueries({
          queryKey: [...ownerKeys.project(workspaceId, projectId), "milestones"],
        }),
        queryClient.invalidateQueries({ queryKey: ownerKeys.project(workspaceId, projectId) }),
      ]);
    },
  });
  const milestoneAction = useMutation({
    mutationFn: ({ milestoneId, value }: { milestoneId: string; value: "start" | "ready" }) =>
      ensure(
        (
          apiClient.api.admin.projects[":projectId"].milestones[":milestoneId"][":action"] as any
        ).$post({ param: { projectId, milestoneId, action: value }, json: { workspaceId } }),
        "Unable to update milestone.",
      ),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: [...ownerKeys.project(workspaceId, projectId), "milestones"],
        }),
        queryClient.invalidateQueries({ queryKey: ownerKeys.project(workspaceId, projectId) }),
      ]),
  });
  if (project.isPending) return <p role="status">Loading project…</p>;
  if (project.isError) return <p role="alert">{project.error.message}</p>;
  return (
    <section className="admin-stack">
      <Link to="/admin/projects">← Projects</Link>
      <h1>{project.data.name}</h1>
      <p>
        {project.data.status} · {project.data.progress.percent}% complete
      </p>
      <p>Next action: {project.data.nextAction.replaceAll("_", " ")}</p>
      {project.data.status === "DRAFT" ? (
        <Button onClick={() => action.mutate("activate")}>Activate project</Button>
      ) : null}
      {project.data.status === "ACTIVE" ? (
        <Button onClick={() => action.mutate("deliver")}>Deliver project</Button>
      ) : null}
      {project.data.status === "DELIVERED" ? (
        <Button onClick={() => action.mutate("complete")}>Complete project</Button>
      ) : null}
      {action.isError ? <p role="alert">{action.error.message}</p> : null}
      <ClientAccessForm
        clientId={project.data.clientId}
        projectId={projectId}
        workspaceId={workspaceId}
      />
      <h2>Milestones</h2>
      <form
        onSubmit={(event: FormEvent) => {
          event.preventDefault();
          createMilestone.mutate();
        }}
      >
        <label htmlFor="milestone-title">Milestone title</label>
        <Input
          id="milestone-title"
          onChange={(event) => setMilestoneTitle(event.target.value)}
          required
          value={milestoneTitle}
        />
        <Button disabled={createMilestone.isPending} type="submit">
          Add milestone
        </Button>
      </form>
      {milestones.isPending ? (
        <p role="status">Loading milestones…</p>
      ) : milestones.data?.length ? (
        <ul className="lead-list">
          {milestones.data.map((milestone: any) => (
            <li key={milestone.id}>
              {milestone.title} · {milestone.status}{" "}
              {milestone.status === "PLANNED" ? (
                <Button
                  onClick={() =>
                    milestoneAction.mutate({ milestoneId: milestone.id, value: "start" })
                  }
                >
                  Start
                </Button>
              ) : null}
              {milestone.status === "IN_PROGRESS" || milestone.status === "CHANGES_REQUESTED" ? (
                <Button
                  onClick={() =>
                    milestoneAction.mutate({ milestoneId: milestone.id, value: "ready" })
                  }
                >
                  Ready for review
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No milestones yet" description="Add the first delivery checkpoint." />
      )}
    </section>
  );
}
export function OwnerProjectDetailPage() {
  return (
    <OwnerGuard>
      <ProjectDetail />
    </OwnerGuard>
  );
}
function ClientDetail() {
  const { clientId = "" } = useParams();
  const { workspaceId } = workspace();
  const client = useQuery({
    queryKey: [...ownerKeys.clients(workspaceId), clientId],
    queryFn: async () =>
      ensure(
        (apiClient.api.admin.clients[":clientId"] as any).$get({
          param: { clientId },
          query: { workspaceId },
        }),
        "Unable to load client.",
      ),
    enabled: Boolean(workspaceId && clientId),
  });
  if (client.isPending) return <p role="status">Loading client…</p>;
  if (client.isError) return <p role="alert">{client.error.message}</p>;
  return (
    <section className="admin-stack">
      <Link to="/admin/clients">← Clients</Link>
      <h1>{client.data.name}</h1>
      <p>
        {client.data.primaryEmail}
        {client.data.company ? ` · ${client.data.company}` : ""}
      </p>
      <h2>Engagements</h2>
      {client.data.projects.length ? (
        <ul className="lead-list">
          {client.data.projects.map((project: any) => (
            <li key={project.id}>
              <Link to={`/admin/projects/${project.id}`}>
                {project.name} · {project.status}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState title="No engagements yet" description="Create a project for this client." />
      )}
    </section>
  );
}
export function OwnerClientDetailPage() {
  return (
    <OwnerGuard>
      <ClientDetail />
    </OwnerGuard>
  );
}
