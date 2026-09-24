import {
  Avatar,
  Button,
  Card,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  EmptyState,
  Progress,
  Separator,
  Skeleton,
  Textarea,
} from "@clientflow/ui";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FormEvent } from "react";
import { useState } from "react";
import { Link, NavLink, useParams } from "react-router";
import { ClientGuard } from "../leads/owner-guard";
import {
  addComment,
  clientProject,
  clientProjects,
  projectActivity,
  projectComments,
  projectKeys,
  projectMilestones,
  reviewMilestone,
} from "./project-api";

type ActivityEventType = Awaited<ReturnType<typeof projectActivity>>["items"][number]["eventType"];
const activityLabels: Record<ActivityEventType, string> = {
  PROJECT_CREATED: "Project created",
  PROJECT_ACTIVATED: "Project activated",
  PROJECT_DELIVERED: "Project delivered",
  MILESTONE_CREATED: "Milestone planned",
  MILESTONE_STARTED: "Milestone started",
  MILESTONE_READY_FOR_REVIEW: "Milestone ready for review",
  MILESTONE_CHANGES_REQUESTED: "Changes requested",
  MILESTONE_APPROVED: "Milestone approved",
  FILE_UPLOADED: "File uploaded",
  COMMENT_CREATED: "Feedback added",
  PROJECT_COMPLETED: "Project completed",
};
function activityLabel(eventType: ActivityEventType) {
  return activityLabels[eventType];
}

function projectTabClassName({ isActive }: { isActive: boolean }) {
  return isActive ? "project-tab project-tab-active" : "project-tab";
}

export function DashboardPage() {
  return (
    <ClientGuard>
      <ProjectListContent dashboard />
    </ClientGuard>
  );
}

export function ProjectListPage() {
  return (
    <ClientGuard>
      <ProjectListContent />
    </ClientGuard>
  );
}

function ProjectListContent({ dashboard = false }: { dashboard?: boolean }) {
  const projects = useInfiniteQuery({
    queryKey: projectKeys.all,
    queryFn: ({ pageParam }) => clientProjects(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
  });
  if (projects.isPending)
    return (
      <div aria-busy="true">
        <p className="sr-only" role="status">
          Loading projects…
        </p>
        <ul aria-hidden="true" className="lead-list">
          {[0, 1, 2].map((key) => (
            <li className="detail-card" key={key}>
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/3" />
            </li>
          ))}
        </ul>
      </div>
    );
  if (projects.isError) return <p role="alert">{projects.error.message}</p>;
  const items = projects.data.pages.flatMap((page) => page.items);
  if (!items.length)
    return (
      <EmptyState
        title="No assigned projects"
        description="Your project workspace will appear here once it is assigned."
      />
    );
  return (
    <section className="admin-stack">
      <h1>{dashboard ? "Dashboard" : "Projects"}</h1>
      <ul className="lead-list">
        {items.map((project) => (
          <li key={project.id}>
            <Link to={`/projects/${project.id}`}>
              <strong>{project.name}</strong>
              <span>
                {project.status} · {project.progress.percent}% complete
              </span>
            </Link>
          </li>
        ))}
      </ul>
      {projects.hasNextPage ? (
        <Button disabled={projects.isFetchingNextPage} onClick={() => projects.fetchNextPage()}>
          Load more projects
        </Button>
      ) : null}
    </section>
  );
}

function Detail() {
  const { projectId = "" } = useParams();
  const project = useQuery({
    queryKey: projectKeys.detail(projectId),
    queryFn: () => clientProject(projectId),
    enabled: Boolean(projectId),
  });
  if (project.isPending) return <p role="status">Loading project…</p>;
  if (project.isError) return <p role="alert">{project.error.message}</p>;
  const item = project.data;
  return (
    <section className="admin-stack">
      <Link to="/projects">← Projects</Link>
      <h1>{item.name}</h1>
      <p>{item.description}</p>
      <p>
        {item.status} · Next: {item.nextAction.replaceAll("_", " ")}
      </p>
      <Progress label="Project progress" value={item.progress.percent} />
      <p>
        {item.progress.approved}/{item.progress.total} milestones approved
      </p>
      <nav aria-label="Project sections" className="project-tabs">
        <NavLink className={projectTabClassName} to={`/projects/${item.id}/milestones`}>
          Milestones
        </NavLink>
        <NavLink className={projectTabClassName} to={`/projects/${item.id}/files`}>
          Files
        </NavLink>
        <NavLink className={projectTabClassName} to={`/projects/${item.id}/feedback`}>
          Feedback
        </NavLink>
        <NavLink className={projectTabClassName} to={`/projects/${item.id}/activity`}>
          Activity
        </NavLink>
      </nav>
      {item.previewUrl ? (
        <a href={item.previewUrl} rel="noreferrer noopener" target="_blank">
          Open preview
        </a>
      ) : null}
      {item.deliveryUrl ? (
        <a href={item.deliveryUrl} rel="noreferrer noopener" target="_blank">
          Open delivery
        </a>
      ) : null}
    </section>
  );
}
export function ProjectOverviewPage() {
  return (
    <ClientGuard>
      <Detail />
    </ClientGuard>
  );
}

export function ProjectMilestonesPage() {
  return (
    <ClientGuard>
      <MilestonesContent />
    </ClientGuard>
  );
}

function MilestonesContent() {
  const { projectId = "" } = useParams();
  const queryClient = useQueryClient();
  const milestones = useQuery({
    queryKey: projectKeys.milestones(projectId),
    queryFn: () => projectMilestones(projectId),
    enabled: Boolean(projectId),
  });
  const [feedback, setFeedback] = useState<Record<string, string>>({});
  const mutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "approve" | "request-changes" }) =>
      reviewMilestone(projectId, id, action, feedback[id]),
    onSuccess: (_result, { id }) => {
      setFeedback(({ [id]: _sent, ...rest }) => rest);
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: projectKeys.all }),
        queryClient.invalidateQueries({ queryKey: projectKeys.detail(projectId) }),
        queryClient.invalidateQueries({ queryKey: projectKeys.milestones(projectId) }),
        queryClient.invalidateQueries({ queryKey: projectKeys.comments(projectId) }),
        queryClient.invalidateQueries({ queryKey: projectKeys.activity(projectId) }),
      ]);
    },
  });
  if (milestones.isPending) return <p role="status">Loading milestones…</p>;
  if (milestones.isError) return <p role="alert">{milestones.error.message}</p>;
  return (
    <section className="admin-stack">
      <h1>Milestones</h1>
      {!milestones.data.length ? (
        <EmptyState
          title="No milestones yet"
          description="Your delivery checkpoints will appear here."
        />
      ) : null}
      {milestones.data.map((item) => (
        <article className="detail-card" key={item.id}>
          <h2>
            {item.position + 1}. {item.title}
          </h2>
          <p>{item.status}</p>
          {item.description ? <p>{item.description}</p> : null}
          {item.dueDate ? <p>Due {new Date(item.dueDate).toLocaleDateString()}</p> : null}
          {item.readyForReviewAt ? (
            <p>Submitted {new Date(item.readyForReviewAt).toLocaleString()}</p>
          ) : null}
          {item.approvedAt ? <p>Approved {new Date(item.approvedAt).toLocaleString()}</p> : null}
          {item.previewUrl ? (
            <a href={item.previewUrl} rel="noreferrer noopener" target="_blank">
              Open preview
            </a>
          ) : null}
          {item.status === "READY_FOR_REVIEW" ? (
            <>
              <Textarea
                aria-label={`Feedback for ${item.title}`}
                onChange={(event) =>
                  setFeedback((current) => ({ ...current, [item.id]: event.target.value }))
                }
                value={feedback[item.id] ?? ""}
              />
              <Dialog>
                <DialogTrigger asChild>
                  <Button variant="outline">Request changes</Button>
                </DialogTrigger>
                <DialogContent aria-describedby={`milestone-changes-description-${item.id}`}>
                  <DialogHeader>
                    <DialogTitle>Request changes to “{item.title}”?</DialogTitle>
                    <DialogDescription id={`milestone-changes-description-${item.id}`}>
                      The owner will be notified and this milestone moves back to in progress.
                      {feedback[item.id]?.trim() ? null : " Describe the changes you need first."}
                    </DialogDescription>
                  </DialogHeader>
                  <DialogFooter>
                    <DialogClose asChild>
                      <Button variant="outline">Cancel</Button>
                    </DialogClose>
                    <DialogClose asChild>
                      <Button
                        disabled={!feedback[item.id]?.trim()}
                        onClick={() => mutation.mutate({ id: item.id, action: "request-changes" })}
                      >
                        Confirm request
                      </Button>
                    </DialogClose>
                  </DialogFooter>
                </DialogContent>
              </Dialog>
              <Button onClick={() => mutation.mutate({ id: item.id, action: "approve" })}>
                Approve
              </Button>
            </>
          ) : null}
        </article>
      ))}
      {mutation.isError ? <p role="alert">{mutation.error.message}</p> : null}
      {mutation.isSuccess ? <p role="status">Milestone review updated.</p> : null}
    </section>
  );
}

export function ProjectFeedbackPage() {
  return (
    <ClientGuard>
      <FeedbackContent />
    </ClientGuard>
  );
}

function FeedbackContent() {
  const { projectId = "" } = useParams();
  const queryClient = useQueryClient();
  const [content, setContent] = useState("");
  const comments = useQuery({
    queryKey: projectKeys.comments(projectId),
    queryFn: () => projectComments(projectId),
    enabled: Boolean(projectId),
  });
  const mutation = useMutation({
    mutationFn: () => addComment(projectId, content),
    onSuccess: () => {
      setContent("");
      return Promise.all([
        queryClient.invalidateQueries({ queryKey: projectKeys.comments(projectId) }),
        queryClient.invalidateQueries({ queryKey: projectKeys.activity(projectId) }),
        queryClient.invalidateQueries({ queryKey: projectKeys.detail(projectId) }),
      ]);
    },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    mutation.mutate();
  }
  if (comments.isPending) return <p role="status">Loading feedback…</p>;
  if (comments.isError) return <p role="alert">{comments.error.message}</p>;
  return (
    <section className="admin-stack">
      <h1>Feedback</h1>
      {!comments.data.length ? (
        <EmptyState title="No feedback yet" description="Start the project conversation here." />
      ) : (
        <Card>
          <ol className="space-y-4">
            {comments.data.map((comment, index) => (
              <li key={String(comment.id)}>
                {index > 0 ? <Separator className="mb-4" /> : null}
                <div className="flex items-start gap-3">
                  <Avatar alt={String(comment.authorName)} />
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-baseline gap-2">
                      <strong>{String(comment.authorName)}</strong>
                      <time className="text-xs text-muted-foreground">
                        {new Date(comment.createdAt).toLocaleString()}
                      </time>
                    </div>
                    <p>{String(comment.content)}</p>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </Card>
      )}
      <form onSubmit={submit}>
        <label htmlFor="feedback">Add feedback</label>
        <Textarea
          id="feedback"
          minLength={1}
          maxLength={4000}
          onChange={(event) => setContent(event.target.value)}
          required
          value={content}
        />
        <Button disabled={mutation.isPending} type="submit">
          Send feedback
        </Button>
        {mutation.isError ? <p role="alert">{mutation.error.message}</p> : null}
        {mutation.isSuccess ? <p role="status">Feedback sent.</p> : null}
      </form>
    </section>
  );
}

export function ProjectActivityPage() {
  return (
    <ClientGuard>
      <ActivityContent />
    </ClientGuard>
  );
}

function ActivityContent() {
  const { projectId = "" } = useParams();
  const activity = useInfiniteQuery({
    queryKey: projectKeys.activity(projectId),
    queryFn: ({ pageParam }) => projectActivity(projectId, pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    enabled: Boolean(projectId),
  });
  if (activity.isPending) return <p role="status">Loading activity…</p>;
  if (activity.isError) return <p role="alert">{activity.error.message}</p>;
  return (
    <section className="admin-stack">
      <h1>Activity</h1>
      {!activity.data.pages[0]?.items.length ? (
        <EmptyState title="No activity yet" description="Project updates will appear here." />
      ) : null}
      <ol className="activity-list">
        {activity.data.pages
          .flatMap((page) => page.items)
          .map((event) => (
            <li key={event.id}>
              <strong>{activityLabel(event.eventType)}</strong>
              {event.milestone ? <span>{event.milestone.title}</span> : null}
              {event.file ? (
                <Link to={`/projects/${projectId}/files`}>{event.file.originalName}</Link>
              ) : null}
              <time>{new Date(event.createdAt).toLocaleString()}</time>
            </li>
          ))}
      </ol>
      {activity.hasNextPage ? (
        <Button disabled={activity.isFetchingNextPage} onClick={() => activity.fetchNextPage()}>
          Load more
        </Button>
      ) : null}
    </section>
  );
}
