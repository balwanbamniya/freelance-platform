import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as authApi from "../auth/auth-api";
import * as projectApi from "./project-api";
import {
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
    clientProjects: vi.fn(),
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

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(authApi.getSession).mockResolvedValue(session);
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

  it("renders unsafe feedback as text and refreshes comments, activity, and detail", async () => {
    const user = userEvent.setup();
    vi.mocked(projectApi.projectComments).mockResolvedValue([
      {
        id: "comment-a",
        authorName: "Owner",
        content: '<img src=x onerror="alert(1)">',
        createdAt: 1,
        kind: "GENERAL",
        milestoneId: null,
      },
    ]);
    vi.mocked(projectApi.addComment).mockResolvedValue([]);
    const client = renderPage("/projects/project-a/feedback", <ProjectFeedbackPage />);
    const invalidate = vi.spyOn(client, "invalidateQueries");
    expect(await screen.findByText('<img src=x onerror="alert(1)">')).toBeVisible();
    expect(document.querySelector("img")).toBeNull();
    await user.type(screen.getByLabelText("Add feedback"), "A safe reply");
    await user.click(screen.getByRole("button", { name: "Send feedback" }));
    await waitFor(() =>
      expect(projectApi.addComment).toHaveBeenCalledWith("project-a", "A safe reply"),
    );
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: projectApi.projectKeys.comments("project-a"),
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: projectApi.projectKeys.activity("project-a"),
    });
    expect(invalidate).toHaveBeenCalledWith({
      queryKey: projectApi.projectKeys.detail("project-a"),
    });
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
    expect(screen.getByRole("button", { name: "Request changes" })).toBeVisible();
    expect(screen.getByText(/Submitted/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Approve" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("changed in another session");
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
