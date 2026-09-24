import {
  Avatar,
  Button,
  Card,
  EmptyState,
  Input,
  Progress,
  Separator,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from "@clientflow/ui";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useParams } from "react-router";
import { useSession } from "../auth/auth-query";
import { ClientAccessForm } from "../client-access/client-access-form";
import { OwnerFilesPanel } from "../files/project-files";
import { OwnerGuard } from "../leads/owner-guard";
import {
  CollectionFiltersForm,
  CollectionPages,
  useCollectionControls,
} from "../owner-discovery/collection-controls";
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
  const controls = useCollectionControls();
  const queryClient = useQueryClient();
  const clients = useQuery({
    queryKey: ownerKeys.clients(workspaceId, controls.filters, controls.cursor),
    queryFn: () => ownerClients(workspaceId, controls.filters, controls.cursor),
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
      return queryClient.invalidateQueries({ queryKey: ownerKeys.clientsBase(workspaceId) });
    },
  });
  if (clients.isPending) return <p role="status">Loading clients…</p>;
  if (clients.isError) return <p role="alert">{clients.error.message}</p>;
  return (
    <section className="admin-stack">
      <h1>Clients</h1>
      <CollectionFiltersForm
        label="Clients"
        filters={controls.filters}
        onApply={controls.apply}
        statuses={["ACTIVE", "ARCHIVED"]}
      />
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
      {clients.data.items.length ? (
        <Table className="responsive-table">
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Primary email</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {clients.data.items.map((client) => (
              <TableRow key={client.id}>
                <TableCell data-label="Name">
                  <Link to={`/admin/clients/${client.id}`}>{client.name}</Link>
                </TableCell>
                <TableCell data-label="Primary email">{client.primaryEmail}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <EmptyState
          title="No matching clients"
          description="Adjust filters or create a client before creating an engagement."
        />
      )}
      <CollectionPages
        label="Client"
        page={controls.page}
        nextCursor={clients.data.nextCursor}
        previous={controls.previous}
        next={controls.next}
      />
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

function ClientPicker({ workspaceId }: { workspaceId: string }) {
  const [search, setSearch] = useState("");
  const [selected, setSelected] = useState<{ id: string; name: string } | null>(null);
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
      <label htmlFor="client-picker-search">Find by name</label>
      <Input
        id="client-picker-search"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <label htmlFor="project-client">Client</label>
      <select
        id="project-client"
        name="clientId"
        required
        value={selected?.id ?? ""}
        onChange={(event) => {
          const match = options.find((client) => client.id === event.target.value);
          setSelected(match ? { id: match.id, name: match.name } : null);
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

function Projects() {
  const workspaceId = useWorkspace();
  const controls = useCollectionControls();
  const [pickerVersion, setPickerVersion] = useState(0);
  const queryClient = useQueryClient();
  const projects = useQuery({
    queryKey: ownerKeys.projects(workspaceId, controls.filters, controls.cursor),
    queryFn: () => ownerProjects(workspaceId, controls.filters, controls.cursor),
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
      setPickerVersion((value) => value + 1);
      return queryClient.invalidateQueries({ queryKey: ownerKeys.projectsBase(workspaceId) });
    },
  });
  if (projects.isPending) return <p role="status">Loading projects…</p>;
  if (projects.isError) return <p role="alert">Unable to load project operations.</p>;
  return (
    <section className="admin-stack">
      <h1>Projects</h1>
      <CollectionFiltersForm
        label="Projects"
        filters={controls.filters}
        onApply={controls.apply}
        statuses={["DRAFT", "ACTIVE", "DELIVERED", "COMPLETED", "ARCHIVED"]}
      />
      <form
        onSubmit={(event) => {
          event.preventDefault();
          create.mutate(event.currentTarget);
        }}
      >
        <ClientPicker key={pickerVersion} workspaceId={workspaceId} />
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
        <Table className="responsive-table">
          <TableHeader>
            <TableRow>
              <TableHead>Name</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {projects.data.items.map((project) => (
              <TableRow key={project.id}>
                <TableCell data-label="Name">
                  <Link to={`/admin/projects/${project.id}`}>{project.name}</Link>
                </TableCell>
                <TableCell data-label="Status">{project.status}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <EmptyState
          title="No projects yet"
          description="Create an engagement for an active client."
        />
      )}
      <CollectionPages
        label="Project"
        page={controls.page}
        nextCursor={projects.data.nextCursor}
        previous={controls.previous}
        next={controls.next}
      />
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
    <article className="space-y-3">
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
        <Card>
          <ol className="space-y-4">
            {comments.data.map((comment, index) => (
              <li key={comment.id}>
                {index > 0 ? <Separator className="mb-4" /> : null}
                <div className="flex items-start gap-3">
                  <Avatar alt={comment.authorName} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <strong>{comment.authorName}</strong>
                      <time className="text-xs text-muted-foreground">
                        {new Date(comment.createdAt).toLocaleString()}
                      </time>
                    </div>
                    <p>{comment.content}</p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </Card>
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
      queryClient.invalidateQueries({ queryKey: ownerKeys.projectsBase(workspaceId) }),
      queryClient.invalidateQueries({ queryKey: ownerKeys.summary(workspaceId) }),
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
        <Card>
          {milestones.data.map((milestone, index) => (
            <div key={milestone.id}>
              {index > 0 ? <Separator className="my-4" /> : null}
              <MilestoneEditor item={milestone} projectId={projectId} workspaceId={workspaceId} />
            </div>
          ))}
        </Card>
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
        queryClient.invalidateQueries({ queryKey: ownerKeys.clientsBase(workspaceId) }),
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
