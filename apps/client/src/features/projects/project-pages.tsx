import { Button, EmptyState, Progress } from "@clientflow/ui";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { FormEvent } from "react";
import { useState } from "react";
import { Link, Navigate, useParams } from "react-router";
import { useSession } from "../auth/auth-query";
import {
  addComment,
  clientProject,
  clientProjects,
  projectActivity,
  projectComments,
  projectMilestones,
  reviewMilestone,
} from "./project-api";

const keys = {
  all: ["client-projects"] as const,
  detail: (id: string) => ["client-projects", id] as const,
  milestones: (id: string) => ["client-projects", id, "milestones"] as const,
  comments: (id: string) => ["client-projects", id, "comments"] as const,
  activity: (id: string) => ["client-projects", id, "activity"] as const,
};

function ClientGuard({ children }: { children: React.ReactNode }) {
  const session = useSession();
  if (session.isPending) return <p role="status">Checking your secure session…</p>;
  if (!session.data?.authenticated || session.data.kind !== "CLIENT")
    return <Navigate replace to="/login" />;
  return children;
}

export function DashboardPage() {
  return (
    <ClientGuard>
      <ProjectListPage dashboard />
    </ClientGuard>
  );
}

export function ProjectListPage({ dashboard = false }: { dashboard?: boolean }) {
  const projects = useQuery({ queryKey: keys.all, queryFn: clientProjects });
  if (projects.isPending) return <p role="status">Loading projects…</p>;
  if (projects.isError) return <p role="alert">{projects.error.message}</p>;
  if (!projects.data.items.length)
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
        {projects.data.items.map((project) => (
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
    </section>
  );
}

function Detail() {
  const { projectId = "" } = useParams();
  const project = useQuery({
    queryKey: keys.detail(projectId),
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
      <nav>
        <Link to="milestones">Milestones</Link>
        {" · "}
        <Link to="feedback">Feedback</Link>
        {" · "}
        <Link to="activity">Activity</Link>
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
  const { projectId = "" } = useParams();
  const queryClient = useQueryClient();
  const milestones = useQuery({
    queryKey: keys.milestones(projectId),
    queryFn: () => projectMilestones(projectId),
    enabled: Boolean(projectId),
  });
  const [feedback, setFeedback] = useState<Record<string, string>>({});
  const mutation = useMutation({
    mutationFn: ({ id, action }: { id: string; action: "approve" | "request-changes" }) =>
      reviewMilestone(projectId, id, action, feedback[id]),
    onSuccess: () =>
      queryClient
        .invalidateQueries({ queryKey: keys.detail(projectId) })
        .then(() => queryClient.invalidateQueries({ queryKey: keys.milestones(projectId) })),
  });
  if (milestones.isPending) return <p role="status">Loading milestones…</p>;
  if (milestones.isError) return <p role="alert">{milestones.error.message}</p>;
  return (
    <ClientGuard>
      <section className="admin-stack">
        <h1>Milestones</h1>
        {milestones.data.map((item) => (
          <article className="detail-card" key={item.id}>
            <h2>
              {item.position + 1}. {item.title}
            </h2>
            <p>{item.status}</p>
            {item.previewUrl ? (
              <a href={item.previewUrl} rel="noreferrer noopener" target="_blank">
                Open preview
              </a>
            ) : null}
            {item.status === "READY_FOR_REVIEW" ? (
              <>
                <textarea
                  aria-label={`Feedback for ${item.title}`}
                  onChange={(event) =>
                    setFeedback((current) => ({ ...current, [item.id]: event.target.value }))
                  }
                  value={feedback[item.id] ?? ""}
                />
                <Button onClick={() => mutation.mutate({ id: item.id, action: "request-changes" })}>
                  Request changes
                </Button>
                <Button onClick={() => mutation.mutate({ id: item.id, action: "approve" })}>
                  Approve
                </Button>
              </>
            ) : null}
          </article>
        ))}
      </section>
    </ClientGuard>
  );
}

export function ProjectFeedbackPage() {
  const { projectId = "" } = useParams();
  const queryClient = useQueryClient();
  const [content, setContent] = useState("");
  const comments = useQuery({
    queryKey: keys.comments(projectId),
    queryFn: () => projectComments(projectId),
    enabled: Boolean(projectId),
  });
  const mutation = useMutation({
    mutationFn: () => addComment(projectId, content),
    onSuccess: () => {
      setContent("");
      return queryClient.invalidateQueries({ queryKey: keys.comments(projectId) });
    },
  });
  function submit(event: FormEvent) {
    event.preventDefault();
    mutation.mutate();
  }
  if (comments.isPending) return <p role="status">Loading feedback…</p>;
  if (comments.isError) return <p role="alert">{comments.error.message}</p>;
  return (
    <ClientGuard>
      <section className="admin-stack">
        <h1>Feedback</h1>
        <ol className="activity-list">
          {comments.data.map((comment) => (
            <li key={String(comment.id)}>
              <strong>{String(comment.authorName)}</strong>
              <p>{String(comment.content)}</p>
            </li>
          ))}
        </ol>
        <form onSubmit={submit}>
          <label htmlFor="feedback">Add feedback</label>
          <textarea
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
        </form>
      </section>
    </ClientGuard>
  );
}

export function ProjectActivityPage() {
  const { projectId = "" } = useParams();
  const activity = useQuery({
    queryKey: keys.activity(projectId),
    queryFn: () => projectActivity(projectId),
    enabled: Boolean(projectId),
  });
  if (activity.isPending) return <p role="status">Loading activity…</p>;
  if (activity.isError) return <p role="alert">{activity.error.message}</p>;
  return (
    <ClientGuard>
      <section className="admin-stack">
        <h1>Activity</h1>
        <ol className="activity-list">
          {activity.data.items.map((event) => (
            <li key={event.id}>
              <strong>{event.eventType.replaceAll("_", " ")}</strong>
              <time>{new Date(event.createdAt).toLocaleString()}</time>
            </li>
          ))}
        </ol>
      </section>
    </ClientGuard>
  );
}
