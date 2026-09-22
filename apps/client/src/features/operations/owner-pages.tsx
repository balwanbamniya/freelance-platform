import { Button, EmptyState, Input, Progress, Textarea } from "@clientflow/ui";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { useSession } from "../auth/auth-query";
import { ClientAccessForm } from "../client-access/client-access-form";
import { OwnerFilesPanel } from "../files/project-files";
import { OwnerGuard } from "../leads/owner-guard";
import {
  addOwnerComment,
  createOwnerClient,
  createOwnerMilestone,
  createOwnerProject,
  ownerActivity,
  ownerClient,
  ownerClients,
  ownerComments,
  ownerKeys,
  ownerMilestones,
  ownerProject,
  ownerProjects,
  transitionOwnerMilestone,
  transitionOwnerProject,
  updateOwnerClient,
  updateOwnerMilestone,
  updateOwnerProject,
} from "./owner-api";

function useWorkspace() {
  const session = useSession();
  return session.data?.authenticated ? (session.data.workspaces[0]?.id ?? "") : "";
}
function optional(value: FormDataEntryValue | null) {
  const normalized = String(value ?? "").trim();
  return normalized || undefined;
}
function dateValue(value: FormDataEntryValue | null) {
  const normalized = optional(value);
  return normalized ? new Date(`${normalized}T00:00:00Z`).getTime() : undefined;
}
function dateInput(value: number | null) {
  return value ? new Date(value).toISOString().slice(0, 10) : "";
}
function ErrorMessage({ error }: { error: Error | null }) {
  return error ? <p role="alert">{error.message}</p> : null;
}

function Clients() {
  const workspaceId = useWorkspace();
  const queryClient = useQueryClient();
  const clients = useQuery({
    queryKey: ownerKeys.clients(workspaceId),
    queryFn: () => ownerClients(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const create = useMutation({
    mutationFn: (form: HTMLFormElement) => {
      const data = new FormData(form);
      return createOwnerClient({
        workspaceId,
        name: String(data.get("name")),
        primaryEmail: String(data.get("email")),
        company: optional(data.get("company")),
      });
    },
    onSuccess: (_, form) => {
      form.reset();
      return queryClient.invalidateQueries({ queryKey: ownerKeys.clients(workspaceId) });
    },
  });
  if (clients.isPending) return <p role="status">Loading clients…</p>;
  if (clients.isError) return <p role="alert">{clients.error.message}</p>;
  return (
    <section className="admin-stack">
      <h1>Clients</h1>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          create.mutate(event.currentTarget);
        }}
      >
        <label htmlFor="client-name">Client name</label>
        <Input id="client-name" name="name" required />
        <label htmlFor="client-email">Primary email</label>
        <Input id="client-email" name="email" required type="email" />
        <label htmlFor="client-company">Company</label>
        <Input id="client-company" maxLength={120} name="company" />
        <Button disabled={create.isPending} type="submit">
          Create client
        </Button>
        <ErrorMessage error={create.error} />
      </form>
      {clients.data.length ? (
        <ul className="lead-list">
          {clients.data.map((client) => (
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
  const workspaceId = useWorkspace();
  const queryClient = useQueryClient();
  const projects = useQuery({
    queryKey: ownerKeys.projects(workspaceId),
    queryFn: () => ownerProjects(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const clients = useQuery({
    queryKey: ownerKeys.clients(workspaceId),
    queryFn: () => ownerClients(workspaceId),
    enabled: Boolean(workspaceId),
  });
  const create = useMutation({
    mutationFn: (form: HTMLFormElement) => {
      const data = new FormData(form);
      return createOwnerProject({
        workspaceId,
        clientId: String(data.get("clientId")),
        name: String(data.get("name")),
        description: optional(data.get("description")),
        targetDate: dateValue(data.get("targetDate")),
        previewUrl: optional(data.get("previewUrl")),
        deliveryUrl: optional(data.get("deliveryUrl")),
      });
    },
    onSuccess: (_, form) => {
      form.reset();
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
        onSubmit={(event) => {
          event.preventDefault();
          create.mutate(event.currentTarget);
        }}
      >
        <label htmlFor="project-client">Client</label>
        <select id="project-client" name="clientId" required>
          <option value="">Choose client</option>
          {clients.data.map((client) => (
            <option key={client.id} value={client.id}>
              {client.name}
            </option>
          ))}
        </select>
        <label htmlFor="project-name">Project name</label>
        <Input id="project-name" name="name" required />
        <label htmlFor="project-description">Description</label>
        <Textarea id="project-description" maxLength={4000} name="description" />
        <label htmlFor="project-target">Target date</label>
        <Input id="project-target" name="targetDate" type="date" />
        <label htmlFor="project-preview">Preview URL</label>
        <Input id="project-preview" name="previewUrl" type="url" />
        <label htmlFor="project-delivery">Delivery URL</label>
        <Input id="project-delivery" name="deliveryUrl" type="url" />
        <Button disabled={create.isPending} type="submit">
          Create project
        </Button>
        <ErrorMessage error={create.error} />
      </form>
      {projects.data.items.length ? (
        <ul className="lead-list">
          {projects.data.items.map((project) => (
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

type Milestone = Awaited<ReturnType<typeof ownerMilestones>>[number];
function MilestoneEditor({
  item,
  projectId,
  workspaceId,
}: {
  item: Milestone;
  projectId: string;
  workspaceId: string;
}) {
  const queryClient = useQueryClient();
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: ownerKeys.project(workspaceId, projectId) });
  const update = useMutation({
    mutationFn: (form: HTMLFormElement) => {
      const data = new FormData(form);
      return updateOwnerMilestone(projectId, item.id, {
        workspaceId,
        title: String(data.get("title")),
        description: optional(data.get("description")),
        position: Number(data.get("position")),
        dueDate: dateValue(data.get("dueDate")),
        previewUrl: optional(data.get("previewUrl")),
      });
    },
    onSuccess: refresh,
  });
  const action = useMutation({
    mutationFn: (value: "start" | "ready") =>
      transitionOwnerMilestone(workspaceId, projectId, item.id, value),
    onSuccess: refresh,
  });
  const editable = ["PLANNED", "IN_PROGRESS", "CHANGES_REQUESTED"].includes(item.status);
  const fieldId = (name: string) => `milestone-${item.id}-${name}`;
  return (
    <article className="detail-card">
      <h3>
        {item.position + 1}. {item.title} · {item.status}
      </h3>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          update.mutate(event.currentTarget);
        }}
      >
        <label htmlFor={fieldId("title")}>Title</label>
        <Input
          id={fieldId("title")}
          defaultValue={item.title}
          disabled={!editable}
          name="title"
          required
        />
        <label htmlFor={fieldId("description")}>Description</label>
        <Textarea
          id={fieldId("description")}
          defaultValue={item.description ?? ""}
          disabled={!editable}
          maxLength={4000}
          name="description"
        />
        <label htmlFor={fieldId("position")}>Order</label>
        <Input
          id={fieldId("position")}
          defaultValue={item.position}
          disabled={!editable}
          min={0}
          name="position"
          required
          type="number"
        />
        <label htmlFor={fieldId("due-date")}>Due date</label>
        <Input
          id={fieldId("due-date")}
          defaultValue={dateInput(item.dueDate)}
          disabled={!editable}
          name="dueDate"
          type="date"
        />
        <label htmlFor={fieldId("preview-url")}>Preview URL</label>
        <Input
          id={fieldId("preview-url")}
          defaultValue={item.previewUrl ?? ""}
          disabled={!editable}
          name="previewUrl"
          type="url"
        />
        {editable ? (
          <Button disabled={update.isPending} type="submit">
            Save milestone
          </Button>
        ) : null}
      </form>
      {item.dueDate ? <p>Due {new Date(item.dueDate).toLocaleDateString()}</p> : null}
      {item.readyForReviewAt ? (
        <p>Submitted {new Date(item.readyForReviewAt).toLocaleString()}</p>
      ) : null}
      {item.approvedAt ? <p>Approved {new Date(item.approvedAt).toLocaleString()}</p> : null}
      {item.status === "PLANNED" ? (
        <Button onClick={() => action.mutate("start")}>Start</Button>
      ) : null}
      {item.status === "IN_PROGRESS" || item.status === "CHANGES_REQUESTED" ? (
        <Button onClick={() => action.mutate("ready")}>Ready for review</Button>
      ) : null}
      <ErrorMessage error={update.error ?? action.error} />
    </article>
  );
}

function OwnerFeedback({ projectId, workspaceId }: { projectId: string; workspaceId: string }) {
  const queryClient = useQueryClient();
  const comments = useQuery({
    queryKey: ownerKeys.comments(workspaceId, projectId),
    queryFn: () => ownerComments(workspaceId, projectId),
  });
  const activity = useInfiniteQuery({
    queryKey: ownerKeys.activity(workspaceId, projectId),
    queryFn: ({ pageParam }) => ownerActivity(workspaceId, projectId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  const add = useMutation({
    mutationFn: (form: HTMLFormElement) => {
      const data = new FormData(form);
      return addOwnerComment(workspaceId, projectId, {
        content: String(data.get("content")),
        kind: "GENERAL",
      });
    },
    onSuccess: (_, form) => {
      form.reset();
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: ownerKeys.comments(workspaceId, projectId) }),
        queryClient.invalidateQueries({ queryKey: ownerKeys.activity(workspaceId, projectId) }),
      ]);
    },
  });
  return (
    <>
      <h2>Feedback</h2>
      {comments.isPending ? (
        <p role="status">Loading feedback…</p>
      ) : comments.isError ? (
        <p role="alert">{comments.error.message}</p>
      ) : comments.data.length ? (
        <ol className="activity-list">
          {comments.data.map((comment) => (
            <li key={comment.id}>
              <strong>{comment.authorName}</strong>
              <p>{comment.content}</p>
            </li>
          ))}
        </ol>
      ) : (
        <EmptyState
          title="No feedback yet"
          description="Messages for this engagement appear here."
        />
      )}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          add.mutate(event.currentTarget);
        }}
      >
        <label htmlFor="owner-feedback">Add feedback</label>
        <Textarea id="owner-feedback" maxLength={4000} minLength={1} name="content" required />
        <Button disabled={add.isPending} type="submit">
          Send feedback
        </Button>
        <ErrorMessage error={add.error} />
      </form>
      <h2>Activity</h2>
      {activity.isPending ? (
        <p role="status">Loading activity…</p>
      ) : activity.isError ? (
        <p role="alert">{activity.error.message}</p>
      ) : (
        <>
          <ol className="activity-list">
            {activity.data.pages
              .flatMap((page) => page.items)
              .map((event) => (
                <li key={event.id}>
                  <strong>{event.eventType.replaceAll("_", " ")}</strong>
                  {event.milestone ? ` · ${event.milestone.title}` : ""}
                  {event.file ? <span> · {event.file.originalName}</span> : ""}
                  <time>{new Date(event.createdAt).toLocaleString()}</time>
                </li>
              ))}
          </ol>
          {activity.hasNextPage ? (
            <Button disabled={activity.isFetchingNextPage} onClick={() => activity.fetchNextPage()}>
              Load more
            </Button>
          ) : null}
        </>
      )}
    </>
  );
}

function ProjectDetail() {
  const { projectId = "" } = useParams();
  const workspaceId = useWorkspace();
  const queryClient = useQueryClient();
  const project = useQuery({
    queryKey: ownerKeys.project(workspaceId, projectId),
    queryFn: () => ownerProject(workspaceId, projectId),
    enabled: Boolean(workspaceId && projectId),
  });
  const milestones = useQuery({
    queryKey: ownerKeys.milestones(workspaceId, projectId),
    queryFn: () => ownerMilestones(workspaceId, projectId),
    enabled: Boolean(workspaceId && projectId),
  });
  const invalidate = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ownerKeys.project(workspaceId, projectId) }),
      queryClient.invalidateQueries({ queryKey: ownerKeys.projects(workspaceId) }),
    ]);
  const update = useMutation({
    mutationFn: (form: HTMLFormElement) => {
      const data = new FormData(form);
      return updateOwnerProject(projectId, {
        workspaceId,
        name: String(data.get("name")),
        description: optional(data.get("description")),
        targetDate: dateValue(data.get("targetDate")),
        previewUrl: optional(data.get("previewUrl")),
        deliveryUrl: optional(data.get("deliveryUrl")),
      });
    },
    onSuccess: invalidate,
  });
  const action = useMutation({
    mutationFn: (value: "activate" | "deliver" | "complete") =>
      transitionOwnerProject(workspaceId, projectId, value),
    onSuccess: invalidate,
  });
  const createMilestone = useMutation({
    mutationFn: (form: HTMLFormElement) => {
      const data = new FormData(form);
      return createOwnerMilestone(projectId, {
        workspaceId,
        title: String(data.get("title")),
        description: optional(data.get("description")),
        position: Number(data.get("position")),
        dueDate: dateValue(data.get("dueDate")),
        previewUrl: optional(data.get("previewUrl")),
      });
    },
    onSuccess: (_, form) => {
      form.reset();
      return invalidate();
    },
  });
  if (project.isPending) return <p role="status">Loading project…</p>;
  if (project.isError) return <p role="alert">{project.error.message}</p>;
  const item = project.data;
  const editable = item.status === "DRAFT" || item.status === "ACTIVE";
  return (
    <section className="admin-stack">
      <Link to="/admin/projects">← Projects</Link>
      <h1>{item.name}</h1>
      <p>
        {item.status} · {item.progress.percent}% complete
      </p>
      <Progress label="Project progress" value={item.progress.percent} />
      <p>Next action: {item.nextAction.replaceAll("_", " ")}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          update.mutate(event.currentTarget);
        }}
      >
        <label htmlFor="project-edit-name">Name</label>
        <Input
          id="project-edit-name"
          defaultValue={item.name}
          disabled={!editable}
          name="name"
          required
        />
        <label htmlFor="project-edit-description">Description</label>
        <Textarea
          id="project-edit-description"
          defaultValue={item.description ?? ""}
          disabled={!editable}
          maxLength={4000}
          name="description"
        />
        <label htmlFor="project-edit-target-date">Target date</label>
        <Input
          id="project-edit-target-date"
          defaultValue={dateInput(item.targetDate)}
          disabled={!editable}
          name="targetDate"
          type="date"
        />
        <label htmlFor="project-edit-preview-url">Preview URL</label>
        <Input
          id="project-edit-preview-url"
          defaultValue={item.previewUrl ?? ""}
          disabled={!editable}
          name="previewUrl"
          type="url"
        />
        <label htmlFor="project-edit-delivery-url">Delivery URL</label>
        <Input
          id="project-edit-delivery-url"
          defaultValue={item.deliveryUrl ?? ""}
          disabled={!editable}
          name="deliveryUrl"
          type="url"
        />
        {editable ? (
          <Button disabled={update.isPending} type="submit">
            Save project
          </Button>
        ) : null}
        <ErrorMessage error={update.error} />
      </form>
      {item.status === "DRAFT" ? (
        <Button onClick={() => action.mutate("activate")}>Activate project</Button>
      ) : null}
      {item.status === "ACTIVE" ? (
        <Button onClick={() => action.mutate("deliver")}>Deliver project</Button>
      ) : null}
      {item.status === "DELIVERED" ? (
        <Button onClick={() => action.mutate("complete")}>Complete project</Button>
      ) : null}
      <ErrorMessage error={action.error} />
      <ClientAccessForm clientId={item.clientId} projectId={projectId} workspaceId={workspaceId} />
      <h2>Milestones</h2>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          createMilestone.mutate(event.currentTarget);
        }}
      >
        <label htmlFor="new-milestone-title">Title</label>
        <Input id="new-milestone-title" name="title" required />
        <label htmlFor="new-milestone-description">Description</label>
        <Textarea id="new-milestone-description" maxLength={4000} name="description" />
        <label htmlFor="new-milestone-position">Order</label>
        <Input
          id="new-milestone-position"
          defaultValue={milestones.data?.length ?? 0}
          min={0}
          name="position"
          required
          type="number"
        />
        <label htmlFor="new-milestone-due-date">Due date</label>
        <Input id="new-milestone-due-date" name="dueDate" type="date" />
        <label htmlFor="new-milestone-preview-url">Preview URL</label>
        <Input id="new-milestone-preview-url" name="previewUrl" type="url" />
        <Button disabled={createMilestone.isPending} type="submit">
          Add milestone
        </Button>
        <ErrorMessage error={createMilestone.error} />
      </form>
      {milestones.isPending ? (
        <p role="status">Loading milestones…</p>
      ) : milestones.isError ? (
        <p role="alert">{milestones.error.message}</p>
      ) : milestones.data.length ? (
        milestones.data.map((milestone) => (
          <MilestoneEditor
            item={milestone}
            key={milestone.id}
            projectId={projectId}
            workspaceId={workspaceId}
          />
        ))
      ) : (
        <EmptyState title="No milestones yet" description="Add the first delivery checkpoint." />
      )}
      <OwnerFeedback projectId={projectId} workspaceId={workspaceId} />
      <OwnerFilesPanel
        projectId={projectId}
        projectStatus={item.status}
        workspaceId={workspaceId}
      />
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
  const workspaceId = useWorkspace();
  const queryClient = useQueryClient();
  const client = useQuery({
    queryKey: ownerKeys.client(workspaceId, clientId),
    queryFn: () => ownerClient(workspaceId, clientId),
    enabled: Boolean(workspaceId && clientId),
  });
  const update = useMutation({
    mutationFn: (form: HTMLFormElement) => {
      const data = new FormData(form);
      return updateOwnerClient(clientId, {
        workspaceId,
        name: String(data.get("name")),
        primaryEmail: String(data.get("email")),
        company: optional(data.get("company")),
      });
    },
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: ownerKeys.client(workspaceId, clientId) }),
        queryClient.invalidateQueries({ queryKey: ownerKeys.clients(workspaceId) }),
      ]),
  });
  if (client.isPending) return <p role="status">Loading client…</p>;
  if (client.isError) return <p role="alert">{client.error.message}</p>;
  const item = client.data;
  return (
    <section className="admin-stack">
      <Link to="/admin/clients">← Clients</Link>
      <h1>{item.name}</h1>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          update.mutate(event.currentTarget);
        }}
      >
        <label htmlFor="client-edit-name">Name</label>
        <Input id="client-edit-name" defaultValue={item.name} name="name" required />
        <label htmlFor="client-edit-email">Primary email</label>
        <Input
          id="client-edit-email"
          defaultValue={item.primaryEmail}
          name="email"
          required
          type="email"
        />
        <label htmlFor="client-edit-company">Company</label>
        <Input
          id="client-edit-company"
          defaultValue={item.company ?? ""}
          maxLength={120}
          name="company"
        />
        <Button disabled={update.isPending} type="submit">
          Save client
        </Button>
        <ErrorMessage error={update.error} />
      </form>
      <h2>Engagements</h2>
      {item.projects.length ? (
        <ul className="lead-list">
          {item.projects.map((project) => (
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
