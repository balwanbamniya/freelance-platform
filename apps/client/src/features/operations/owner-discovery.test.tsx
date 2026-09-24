import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as authApi from "../auth/auth-api";
import { AdminPage } from "../leads/admin-page";
import * as ownerApi from "./owner-api";
import { OwnerClientsPage, OwnerProjectsPage } from "./owner-pages";

vi.mock("../auth/auth-api", () => ({ getSession: vi.fn() }));
vi.mock("../client-access/client-access-form", () => ({ ClientAccessForm: () => null }));
vi.mock("./owner-api", async (importOriginal) => ({
  ...(await importOriginal<typeof import("./owner-api")>()),
  ownerClients: vi.fn(),
  ownerProjects: vi.fn(),
  ownerSummary: vi.fn(),
  createOwnerClient: vi.fn(),
  createOwnerProject: vi.fn(),
}));

const workspaceId = "10000000-0000-4000-8000-000000000001";
const session = {
  authenticated: true as const,
  expiresAt: 4_000_000_000_000,
  kind: "OWNER" as const,
  clientProjects: [],
  user: { id: "owner", name: "Owner", email: "owner@example.test" },
  workspaces: [{ id: workspaceId, name: "Studio", slug: "studio", role: "OWNER" as const }],
};

function renderPage(path: string) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin" element={<AdminPage />} />
          <Route path="/admin/clients" element={<OwnerClientsPage />} />
          <Route path="/admin/projects" element={<OwnerProjectsPage />} />
          <Route path="/login" element={<h1>Login</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(authApi.getSession).mockResolvedValue(session);
  vi.mocked(ownerApi.ownerSummary).mockResolvedValue({
    conversion: { total: 0, converted: 0, percent: 0 },
    activeProjects: 2,
    pendingMilestoneReviews: 1,
    leadStatuses: { INQUIRY: 0 },
  } as never);
  vi.mocked(ownerApi.ownerClients).mockResolvedValue({ items: [], nextCursor: null } as never);
  vi.mocked(ownerApi.ownerProjects).mockResolvedValue({ items: [], nextCursor: null } as never);
});

describe("owner discovery", () => {
  it("shows scoped summary metrics", async () => {
    renderPage("/admin");
    expect(await screen.findByText("Active projects: 2")).toBeVisible();
    expect(screen.getByText("Milestones awaiting review: 1")).toBeVisible();
    expect(ownerApi.ownerSummary).toHaveBeenCalledWith(workspaceId);
  });

  it("pages clients and reapplies filters from the first page", async () => {
    const user = userEvent.setup();
    vi.mocked(ownerApi.ownerClients).mockImplementation(
      async (_workspace, _filters, cursor) =>
        ({
          items: [
            { id: cursor ? "second" : "first", name: cursor ? "Second Client" : "First Client" },
          ],
          nextCursor: cursor ? null : "next",
        }) as never,
    );
    renderPage("/admin/clients");
    expect(await screen.findByText("First Client")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Next" }));
    expect(await screen.findByText("Second Client")).toBeVisible();
    await user.type(screen.getByLabelText("Search clients"), "First");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    await waitFor(() =>
      expect(ownerApi.ownerClients).toHaveBeenCalledWith(
        workspaceId,
        { search: "First" },
        undefined,
      ),
    );
    expect(screen.getByText("Page 1")).toBeVisible();
  });

  it("loads later client-picker pages for project creation", async () => {
    const user = userEvent.setup();
    vi.mocked(ownerApi.ownerClients).mockImplementation(
      async (_workspace, _filters, cursor) =>
        ({
          items: [
            {
              id: cursor ? "later-client" : "first-client",
              name: cursor ? "Later Client" : "First Client",
            },
          ],
          nextCursor: cursor ? null : "next-client-page",
        }) as never,
    );
    renderPage("/admin/projects");
    await screen.findByRole("heading", { name: "Projects" });
    await user.click(await screen.findByRole("button", { name: "More clients" }));
    expect(await screen.findByRole("option", { name: "Later Client" })).toBeVisible();
    await user.selectOptions(screen.getByLabelText("Client"), "later-client");
    expect(screen.getByRole("option", { name: "Later Client" })).toBeVisible();
  });
});
