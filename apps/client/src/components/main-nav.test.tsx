import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as authApi from "../features/auth/auth-api";
import { MainNav } from "./main-nav";

vi.mock("../features/auth/auth-api", () => ({
  getSession: vi.fn(),
  logout: vi.fn(),
}));

const ownerSession = {
  authenticated: true as const,
  expiresAt: 1_800_000_000_000,
  kind: "OWNER" as const,
  clientProjects: [],
  user: { email: "owner@clientflow.test", id: "owner-user", name: "Synthetic Owner" },
  workspaces: [{ id: "workspace-a", name: "Workspace A", role: "OWNER" as const, slug: "a" }],
};

const clientSession = {
  authenticated: true as const,
  expiresAt: 1_800_000_000_000,
  kind: "CLIENT" as const,
  clientProjects: [
    {
      clientId: "client-a",
      projectId: "project-a",
      role: "CLIENT" as const,
      workspaceId: "workspace-a",
    },
  ],
  user: { email: "client@clientflow.test", id: "client-user", name: "Synthetic Client" },
  workspaces: [],
};

function renderNav() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter>
        <MainNav />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
});

describe("MainNav", () => {
  it("renders nothing for an unauthenticated session", async () => {
    vi.mocked(authApi.getSession).mockResolvedValue({ authenticated: false });
    const { container } = renderNav();
    await vi.waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it("shows client-facing links for a CLIENT session", async () => {
    vi.mocked(authApi.getSession).mockResolvedValue(clientSession);
    renderNav();

    expect(await screen.findByRole("link", { name: "Dashboard" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Projects" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Account" })).toBeVisible();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Leads" })).not.toBeInTheDocument();
  });

  it("shows owner console links for an OWNER session", async () => {
    vi.mocked(authApi.getSession).mockResolvedValue(ownerSession);
    renderNav();

    expect(await screen.findByRole("link", { name: "Leads" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Proposals" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Clients" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Projects" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Account" })).toBeVisible();
    expect(screen.queryByRole("link", { name: "Dashboard" })).not.toBeInTheDocument();
  });
});
