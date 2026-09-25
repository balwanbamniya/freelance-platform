import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as authApi from "../auth/auth-api";
import * as projectApi from "./project-api";
import {
  DashboardPage,
  ProjectActivityPage,
  ProjectFeedbackPage,
  ProjectListPage,
  ProjectMilestonesPage,
} from "./project-pages";

vi.mock("../auth/auth-api", () => ({ getSession: vi.fn() }));
vi.mock("./project-api", async (importOriginal) => {
  const original = await importOriginal<typeof import("./project-api")>();
  return {
    ...original,
    addComment: vi.fn(),
    clientProject: vi.fn(),
    clientProjects: vi.fn(),
    deleteProjectComment: vi.fn(),
    updateProjectComment: vi.fn(),
    projectActivity: vi.fn(),
    projectComments: vi.fn(),
    projectMilestones: vi.fn(),
    reviewMilestone: vi.fn(),
  };
});

const session = {
  authenticated: true as const,
  expiresAt: 4_000_000_000_000,
  kind: "CLIENT" as const,
  clientProjects: [
    {
      clientId: "client-a",
      projectId: "project-a",
      role: "CLIENT" as const,
      workspaceId: "workspace-a",
    },
  ],
  user: { id: "client-user", email: "client@example.test", name: "Client" },
  workspaces: [],
};

function renderPage(path: string, element: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/projects" element={element} />
          <Route path="/projects/:projectId/*" element={element} />
          <Route path="/login" element={<h1>Login</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  return client;
}

const project = {
  id: "project-a",
  workspaceId: "workspace-a",
  clientId: "client-a",
  name: "Client dashboard",
  description: "A dashboard build",
  status: "ACTIVE",
  startDate: 1,
  targetDate: null,
  previewUrl: null,
  deliveryUrl: null,
  completedAt: null,
  progress: { approved: 0, total: 1, percent: 0 },
  nextAction: "REVIEW_MILESTONE",
} as unknown as Awaited<ReturnType<typeof projectApi.clientProject>>;

type Comment = Awaited<ReturnType<typeof projectApi.projectComments>>[number];
function comment(overrides: Partial<Comment>): Comment {
  return {
    id: "comment-a",
    authorName: "Owner",
    authorRole: "OWNER",
    authorUserId: "owner-user",
    content: "Hello",
    createdAt: 1,
    deletedAt: null,
    editedAt: null,
    kind: "GENERAL",
    milestoneId: null,
    parentId: null,
    ...overrides,
  };
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(authApi.getSession).mockResolvedValue(session);
  vi.mocked(projectApi.clientProject).mockResolvedValue(project);
});

describe("client project pages", () => {
  it("renders the empty project dashboard after its loading state", async () => {
    let finishProjects!: () => void;
    vi.mocked(projectApi.clientProjects).mockImplementation(
      () =>
        new Promise((resolve) => {
          finishProjects = () => resolve({ items: [], nextCursor: null });
        }),
    );
    renderPage("/projects", <ProjectListPage />);
    expect(screen.getByRole("status")).toHaveTextContent("Checking your secure session");
    await waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Loading projects"));
    finishProjects();
    expect(await screen.findByText("No assigned projects")).toBeVisible();
  });

  it("renders feedback markdown safely and refreshes comments, activity, and detail", async () => {
    const user = userEvent.setup();
    vi.mocked(projectApi.projectComments).mockResolvedValue([
      comment({
        content:
          '**Bold** <img src=x onerror="alert(1)"> [bad](javascript:alert(1)) [ok](https://example.test)',
      }),
    ]);
    vi.mocked(projectApi.addComment).mockResolvedValue([]);
    const client = renderPage("/projects/project-a/feedback", <ProjectFeedbackPage />);
    const invalidate = vi.spyOn(client, "invalidateQueries");
    expect(await screen.findByText("Bold")).toContainHTML("Bold");
    expect(screen.getByText("Bold").tagName).toBe("STRONG");
    expect(document.querySelector("img")).toBeNull();
    expect(document.querySelector('a[href^="javascript"]')).toBeNull();
    expect(screen.queryByRole("link", { name: "bad" })).toBeNull();
    const safe = screen.getByRole("link", { name: "ok" });
    expect(safe).toHaveAttribute("href", "https://example.test");
    expect(safe).toHaveAttribute("rel", "noopener noreferrer nofollow");
    expect(screen.getByText("Owner", { selector: "span" })).toBeVisible();
    await user.type(screen.getByLabelText("Add feedback"), "A safe reply");
    await user.click(screen.getByRole("button", { name: "Send feedback" }));
    await waitFor(() =>
      expect(projectApi.addComment).toHaveBeenCalledWith("project-a", "A safe reply", undefined),
    );
    await waitFor(() =>
      expect(invalidate).toHaveBeenCalledWith({
        queryKey: projectApi.projectKeys.detail("project-a"),
      }),
    );
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: projectApi.projectKeys.comments("project-a"),
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: projectApi.projectKeys.activity("project-a"),
    });
  });

  it("lets authors edit, delete and reply while hiding controls on others' comments", async () => {
    const user = userEvent.setup();
    const thread = [
      comment({ id: "owner-comment", content: "From the owner" }),
      comment({
        id: "own-comment",
        authorName: "Client",
        authorRole: "CLIENT",
        authorUserId: "client-user",
        content: "From me",
        editedAt: 2,
      }),
      comment({
        id: "deleted-comment",
        authorName: "Client",
        authorRole: "CLIENT",
        authorUserId: "client-user",
        content: "",
        deletedAt: 3,
      }),
    ];
    vi.mocked(projectApi.projectComments).mockResolvedValue(thread);
    vi.mocked(projectApi.updateProjectComment).mockResolvedValue(thread);
    vi.mocked(projectApi.deleteProjectComment).mockResolvedValue(thread);
    vi.mocked(projectApi.addComment).mockResolvedValue(thread);
    renderPage("/projects/project-a/feedback", <ProjectFeedbackPage />);
    expect(await screen.findByText("From me")).toBeVisible();
    expect(screen.getByText("(edited)")).toBeVisible();
    expect(screen.getByText("Comment deleted")).toBeVisible();
    expect(screen.getAllByRole("button", { name: "Edit" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Delete" })).toHaveLength(1);

    await user.click(screen.getByRole("button", { name: "Edit" }));
    const editor = screen.getByLabelText("Edit comment");
    await user.clear(editor);
    await user.type(editor, "Edited text");
    await user.click(screen.getByRole("button", { name: "Save edit" }));
    await waitFor(() =>
      expect(projectApi.updateProjectComment).toHaveBeenCalledWith(
        "project-a",
        "own-comment",
        "Edited text",
      ),
    );

    await user.click(screen.getByRole("button", { name: "Delete" }));
    await user.click(await screen.findByRole("button", { name: "Delete comment" }));
    await waitFor(() =>
      expect(projectApi.deleteProjectComment).toHaveBeenCalledWith("project-a", "own-comment"),
    );

    await user.click(screen.getAllByRole("button", { name: "Reply" })[0] as HTMLElement);
    await user.type(screen.getByLabelText("Reply to Owner"), "Thanks!");
    await user.click(screen.getByRole("button", { name: "Send reply" }));
    await waitFor(() =>
      expect(projectApi.addComment).toHaveBeenCalledWith("project-a", "Thanks!", "owner-comment"),
    );
  });

  it("shows a dashboard that highlights milestones awaiting the client's review", async () => {
    vi.mocked(projectApi.clientProjects).mockResolvedValue({
      items: [
        {
          ...project,
          awaitingReview: 1,
          nextMilestone: {
            id: "milestone-a",
            title: "Design",
            status: "READY_FOR_REVIEW",
            dueDate: null,
          },
        },
      ],
      nextCursor: null,
    } as unknown as Awaited<ReturnType<typeof projectApi.clientProjects>>);
    renderPage("/projects", <DashboardPage />);
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeVisible();
    expect(screen.getByText("1 milestone is waiting for your review.")).toBeVisible();
    expect(screen.getByText("Your review is needed")).toBeVisible();
    expect(screen.getByRole("link", { name: "Review 1 milestone" })).toHaveAttribute(
      "href",
      "/projects/project-a/milestones",
    );
  });

  it("shows review timestamps, legal actions, and milestone mutation errors", async () => {
    const user = userEvent.setup();
    vi.mocked(projectApi.projectMilestones).mockResolvedValue([
      {
        id: "milestone-a",
        title: "Review",
        description: "Check spacing",
        status: "READY_FOR_REVIEW",
        position: 0,
        dueDate: 1_800_000_000_000,
        previewUrl: "https://preview.example.test",
        readyForReviewAt: 1_799_000_000_000,
        approvedAt: null,
      },
    ]);
    vi.mocked(projectApi.reviewMilestone).mockRejectedValue(
      new Error("The milestone changed in another session."),
    );
    renderPage("/projects/project-a/milestones", <ProjectMilestonesPage />);
    expect(await screen.findByRole("button", { name: "Approve" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Milestones" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    expect(screen.getByRole("button", { name: "Request changes" })).toBeVisible();
    expect(screen.getByText(/Submitted/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Approve" }));
    expect(await screen.findByText(/changed in another session/)).toBeVisible();
  });

  it("loads another stable activity page and uses friendly event labels", async () => {
    const user = userEvent.setup();
    vi.mocked(projectApi.projectActivity)
      .mockResolvedValueOnce({
        items: [
          {
            id: "event-b",
            eventType: "MILESTONE_APPROVED",
            createdAt: 2,
            milestone: { id: "milestone-a", title: "Review" },
            file: null,
          },
        ],
        nextCursor: "next",
      })
      .mockResolvedValueOnce({
        items: [
          {
            id: "event-a",
            eventType: "PROJECT_CREATED",
            createdAt: 1,
            milestone: null,
            file: null,
          },
        ],
        nextCursor: null,
      });
    renderPage("/projects/project-a/activity", <ProjectActivityPage />);
    expect(await screen.findByText("Milestone approved")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Load more" }));
    expect(await screen.findByText("Project created")).toBeVisible();
    expect(projectApi.projectActivity).toHaveBeenLastCalledWith("project-a", "next");
  });

  it("redirects signed-out visitors before loading project data", async () => {
    vi.mocked(authApi.getSession).mockResolvedValue({ authenticated: false } as never);
    renderPage("/projects/project-a/milestones", <ProjectMilestonesPage />);
    expect(await screen.findByRole("heading", { name: "Login" })).toBeVisible();
    expect(projectApi.projectMilestones).not.toHaveBeenCalled();
  });
});
