import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as authApi from "../auth/auth-api";
import * as projectApi from "../projects/project-api";
import { formatBytes, ProjectFilesPage, uploaderLabel } from "./project-files";

vi.mock("../auth/auth-api", () => ({ getSession: vi.fn() }));
vi.mock("../projects/project-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../projects/project-api")>()),
  clientProject: vi.fn(),
  projectFiles: vi.fn(),
  projectMilestones: vi.fn(),
}));

const session = {
  authenticated: true as const,
  expiresAt: 4_000_000_000_000,
  kind: "CLIENT" as const,
  clientProjects: [],
  user: { id: "client", email: "client@example.test", name: "Client" },
  workspaces: [],
};

function renderPage() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={["/projects/project-a/files"]}>
        <Routes>
          <Route path="/projects/:projectId/files" element={<ProjectFilesPage />} />
          <Route path="/login" element={<h1>Login</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(authApi.getSession).mockResolvedValue(session);
  vi.mocked(projectApi.clientProject).mockResolvedValue({
    id: "project-a",
    name: "Launch",
    status: "DELIVERED",
    nextAction: "REVIEW_DELIVERY",
    progress: { approved: 1, total: 1, percent: 100 },
  } as Awaited<ReturnType<typeof projectApi.clientProject>>);
  vi.mocked(projectApi.projectMilestones).mockResolvedValue([
    { id: "milestone-a", title: "Review" } as Awaited<
      ReturnType<typeof projectApi.projectMilestones>
    >[number],
  ]);
  vi.mocked(projectApi.projectFiles).mockResolvedValue({
    items: [
      {
        id: "file-a",
        originalName: "handoff.pdf",
        contentType: "application/pdf",
        size: 73,
        createdAt: 1,
        uploader: { id: "owner", name: "Owner", role: "OWNER" },
        milestone: { id: "milestone-a", title: "Review" },
      },
    ],
    nextCursor: null,
  });
});

describe("project files", () => {
  it("renders an accessible delivery file browser with milestone context", async () => {
    renderPage();
    expect(
      await screen.findByRole("heading", { name: "Final delivery" }, { timeout: 5_000 }),
    ).toBeVisible();
    expect(screen.getByLabelText("Choose a file")).toBeVisible();
    expect(screen.getByLabelText("Milestone (optional)")).toHaveValue("");
    expect(await screen.findByText("handoff.pdf")).toBeVisible();
    expect(screen.getByText("Milestone: Review")).toBeVisible();
    expect(screen.getByText(/73 B · uploaded by The team/)).toBeVisible();
    const download = screen.getByRole("link", { name: "Download handoff.pdf" });
    expect(download).toHaveAttribute(
      "href",
      expect.stringContaining("/api/projects/project-a/files/file-a/download"),
    );
    expect(screen.getByText(/Allowed: PDF, Office, images/)).toBeVisible();
  });
});

describe("file helpers", () => {
  it("formats sizes in readable units", () => {
    expect(formatBytes(73)).toBe("73 B");
    expect(formatBytes(1536)).toBe("1.5 KB");
    expect(formatBytes(200 * 1024)).toBe("200 KB");
    expect(formatBytes(3 * 1024 * 1024)).toBe("3.0 MB");
  });

  it("labels uploaders relative to the viewer", () => {
    const owner = { id: "owner", name: "Balwan", role: "OWNER" as const };
    const client = { id: "client", name: "Jordan", role: "CLIENT" as const };
    expect(uploaderLabel(owner, "owner", "OWNER")).toBe("You");
    expect(uploaderLabel(owner, "client", "CLIENT")).toBe("The team");
    expect(uploaderLabel(client, "owner", "OWNER")).toBe("Jordan");
  });
});
