import {
  Badge,
  Button,
  buttonVariants,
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
  Skeleton,
  Textarea,
} from "@clientflow/ui";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import { Link, NavLink, useParams } from "react-router";
import { livePolling } from "../../lib/live-polling";
import { useSession } from "../auth/auth-query";
import { CommentThread } from "../comments/comment-thread";
import { ClientGuard } from "../leads/owner-guard";
import { milestoneStatusLabels, nextActionCopyFor, projectStatusLabels } from "./labels";
import {
  addComment,
  clientProject,
  clientProjects,
  deleteProjectComment,
  projectActivity,
  projectComments,
  projectKeys,
  projectMilestones,
  reviewMilestone,
  updateProjectComment,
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

function formatDate(value: number | null | undefined) {
  return value ? new Date(value).toLocaleDateString() : null;
}

function NextActionCallout({ action }: { action: string }) {
  const copy = nextActionCopyFor(action);
  return (
    <div className={action === "REVIEW_MILESTONE" ? "callout callout-attention" : "callout"}>
      <strong>{copy.title}</strong>
      {copy.description ? <span>{copy.description}</span> : null}
    </div>
  );
}

export function DashboardPage() {
  return (
    <ClientGuard>
      <DashboardContent />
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

function useClientProjects() {
  return useInfiniteQuery({
    queryKey: projectKeys.all,
    queryFn: ({ pageParam }) => clientProjects(pageParam),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (page) => page.nextCursor ?? undefined,
    ...livePolling,
  });
}

function ProjectsLoading() {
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
}

const noProjects = (
  <EmptyState
    title="No assigned projects"
    description="Your project workspace will appear here once it is assigned."
  />
);

function DashboardContent() {
  const projects = useClientProjects();
  if (projects.isPending) return <ProjectsLoading />;
  if (projects.isError) return <p role="alert">{projects.error.message}</p>;
  const items = projects.data.pages.flatMap((page) => page.items);
  if (!items.length) return noProjects;
  const needsReview = items.reduce((sum, item) => sum + item.awaitingReview, 0);
  return (
    <section className="admin-stack">
      <h1>Dashboard</h1>
      <p>
        {needsReview
          ? `${needsReview} milestone${needsReview === 1 ? " is" : "s are"} waiting for your review.`
          : "Nothing needs your attention right now."}
      </p>
      <ul className="dashboard-grid">
        {items.map((project) => (
          <li key={project.id}>
            <Card className="dashboard-card">
              <div className="dashboard-card-head">
                <Link to={`/projects/${project.id}`}>
                  <strong>{project.name}</strong>
                </Link>
                <Badge variant={project.awaitingReview ? "warning" : "default"}>
                  {projectStatusLabels[project.status] ?? project.status}
                </Badge>
              </div>
              <Progress label={`${project.name} progress`} value={project.progress.percent} />
              <span className="field-help">
                {project.progress.approved}/{project.progress.total} milestones approved ·{" "}
                {project.progress.percent}%
              </span>
              <NextActionCallout action={project.nextAction} />
              {project.nextMilestone ? (
                <p>
                  Next milestone: <strong>{project.nextMilestone.title}</strong> (
                  {milestoneStatusLabels[project.nextMilestone.status]}
                  {project.nextMilestone.dueDate
                    ? `, due ${formatDate(project.nextMilestone.dueDate)}`
                    : ""}
                  )
                </p>
              ) : null}
              {project.targetDate ? <p>Target date: {formatDate(project.targetDate)}</p> : null}
              <div className="actions">
                {project.awaitingReview ? (
                  <Link
                    className={buttonVariants({ size: "small" })}
                    to={`/projects/${project.id}/milestones`}
                  >
                    Review {project.awaitingReview} milestone
                    {project.awaitingReview === 1 ? "" : "s"}
                  </Link>
                ) : null}
                {project.previewUrl ? (
                  <a
                    className={buttonVariants({ size: "small", variant: "outline" })}
                    href={project.previewUrl}
                    rel="noreferrer noopener"
                    target="_blank"
                  >
                    Open preview
                  </a>
                ) : null}
                {project.deliveryUrl ? (
                  <a
                    className={buttonVariants({ size: "small", variant: "outline" })}
                    href={project.deliveryUrl}
                    rel="noreferrer noopener"
                    target="_blank"
                  >
                    Open delivery
                  </a>
                ) : null}
              </div>
            </Card>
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

function ProjectListContent() {
  const projects = useClientProjects();
  if (projects.isPending) return <ProjectsLoading />;
  if (projects.isError) return <p role="alert">{projects.error.message}</p>;
  const items = projects.data.pages.flatMap((page) => page.items);
  if (!items.length) return noProjects;
  return (
    <section className="admin-stack">
      <h1>Projects</h1>
      <ul className="lead-list">
        {items.map((project) => (
          <li key={project.id}>
            <Link to={`/projects/${project.id}`}>
              <strong>{project.name}</strong>
              <span>
                {projectStatusLabels[project.status] ?? project.status} · {project.progress.percent}
                % complete · {nextActionCopyFor(project.nextAction).title}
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

function useClientProject(projectId: string) {
  return useQuery({
    queryKey: projectKeys.detail(projectId),
    queryFn: () => clientProject(projectId),
    enabled: Boolean(projectId),
    ...livePolling,
  });
}

/** Shared header and section tabs for every client project page. */
export function ProjectLayout({ children }: { children: ReactNode }) {
  const { projectId = "" } = useParams();
  const project = useClientProject(projectId);
  if (project.isPending) return <p role="status">Loading project…</p>;
  if (project.isError) return <p role="alert">{project.error.message}</p>;
  const item = project.data;
  return (
    <section className="admin-stack">
      <Link to="/projects">← Projects</Link>
      <div className="dashboard-card-head">
        <h1>{item.name}</h1>
        <Badge>{projectStatusLabels[item.status] ?? item.status}</Badge>
      </div>
      <NextActionCallout action={item.nextAction} />
      <Progress label="Project progress" value={item.progress.percent} />
      <p>
        {item.progress.approved}/{item.progress.total} milestones approved
      </p>
      <nav aria-label="Project sections" className="project-tabs">
        <NavLink className={projectTabClassName} end to={`/projects/${item.id}`}>
          Overview
        </NavLink>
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
      {children}
    </section>
  );
}

function Detail() {
  const { projectId = "" } = useParams();
  const project = useClientProject(projectId);
  if (!project.data) return null;
  const item = project.data;
  return (
    <div className="admin-stack">
      <h2>Overview</h2>
      {item.description ? <p>{item.description}</p> : null}
      <dl className="detail-card">
        <dt>Started</dt>
        <dd>{formatDate(item.startDate) ?? "Not started yet"}</dd>
        <dt>Target date</dt>
        <dd>{formatDate(item.targetDate) ?? "Not set"}</dd>
        {item.completedAt ? (
          <>
            <dt>Completed</dt>
            <dd>{formatDate(item.completedAt)}</dd>
          </>
        ) : null}
      </dl>
      <div className="actions">
        {item.previewUrl ? (
          <a
            className={buttonVariants({ variant: "outline" })}
            href={item.previewUrl}
            rel="noreferrer noopener"
            target="_blank"
          >
            Open preview
          </a>
        ) : null}
        {item.deliveryUrl ? (
          <a
            className={buttonVariants({ variant: "outline" })}
            href={item.deliveryUrl}
            rel="noreferrer noopener"
            target="_blank"
          >
            Open delivery
          </a>
        ) : null}
      </div>
    </div>
  );
}
export function ProjectOverviewPage() {
  return (
    <ClientGuard>
      <ProjectLayout>
        <Detail />
      </ProjectLayout>
    </ClientGuard>
  );
}

export function ProjectMilestonesPage() {
  return (
    <ClientGuard>
      <ProjectLayout>
        <MilestonesContent />
      </ProjectLayout>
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
    ...livePolling,
  });
  const [feedback, setFeedback] = useState<Record<string, string>>({});
  const mutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "approve" | "request-changes" }) =>
      reviewMilestone(projectId, id, action, feedback[id]),
    onSuccess: (result, { id }) => {
      setFeedback(({ [id]: _sent, ...rest }) => rest);
      queryClient.setQueryData(projectKeys.milestones(projectId), result);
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
      <h2>Milestones</h2>
      {!milestones.data.length ? (
        <EmptyState
          title="No milestones yet"
          description="Your delivery checkpoints will appear here."
        />
      ) : null}
      {milestones.data.map((item) => (
        <article className="detail-card" key={item.id}>
          <h3>
            {item.position + 1}. {item.title}
          </h3>
          <p>
            <Badge
              variant={
                item.status === "APPROVED"
                  ? "success"
                  : item.status === "READY_FOR_REVIEW"
                    ? "warning"
                    : item.status === "CHANGES_REQUESTED"
                      ? "danger"
                      : "default"
              }
            >
              {milestoneStatusLabels[item.status] ?? item.status}
            </Badge>
          </p>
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
      <ProjectLayout>
        <FeedbackContent />
      </ProjectLayout>
    </ClientGuard>
  );
}

function FeedbackContent() {
  const { projectId = "" } = useParams();
  const session = useSession();
  const viewerId = session.data?.authenticated ? session.data.user.id : undefined;
  return (
    <section className="admin-stack">
      <h2>Feedback</h2>
      <CommentThread
        add={(content, parentId) => addComment(projectId, content, parentId)}
        emptyDescription="Start the project conversation here."
        enabled={Boolean(projectId)}
        list={() => projectComments(projectId)}
        queryKey={projectKeys.comments(projectId)}
        relatedKeys={[projectKeys.activity(projectId), projectKeys.detail(projectId)]}
        remove={(commentId) => deleteProjectComment(projectId, commentId)}
        update={(commentId, content) => updateProjectComment(projectId, commentId, content)}
        viewerId={viewerId}
      />
    </section>
  );
}

export function ProjectActivityPage() {
  return (
    <ClientGuard>
      <ProjectLayout>
        <ActivityContent />
      </ProjectLayout>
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
    ...livePolling,
  });
  if (activity.isPending) return <p role="status">Loading activity…</p>;
  if (activity.isError) return <p role="alert">{activity.error.message}</p>;
  return (
    <section className="admin-stack">
      <h2>Activity</h2>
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
