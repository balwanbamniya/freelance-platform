import { ThemeProvider } from "@clientflow/ui";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AppShell } from "../components/app-shell";
import { AccountPage } from "../features/auth/account-page";
import * as authApi from "../features/auth/auth-api";
import { LoginPage } from "../features/auth/login-page";
import { VerifyPage } from "../features/auth/verify-page";
import { HomePage } from "../features/home/home-page";
import { NotFoundPage } from "../features/not-found/not-found-page";

vi.mock("../features/auth/auth-api", () => ({
  getSession: vi.fn(),
  logout: vi.fn(),
  requestMagicLink: vi.fn(),
  verifyMagicLink: vi.fn(),
}));

const ownerSession = {
  authenticated: true as const,
  expiresAt: 1_800_000_000_000,
  kind: "OWNER" as const,
  clientProjects: [],
  user: { email: "owner@clientflow.test", id: "owner-user", name: "Synthetic Owner" },
  workspaces: [{ id: "workspace-a", name: "Workspace A", role: "OWNER" as const, slug: "a" }],
};

function renderApp(initialEntry: string) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <ThemeProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={[initialEntry]}>
          <Routes>
            <Route Component={AppShell}>
              <Route index Component={HomePage} />
              <Route path="login" Component={LoginPage} />
              <Route path="account" Component={AccountPage} />
              <Route path="dashboard" element={<h1>Dashboard</h1>} />
              <Route path="auth/verify" Component={VerifyPage} />
              <Route path="*" Component={NotFoundPage} />
            </Route>
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>
    </ThemeProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(authApi.getSession).mockResolvedValue(ownerSession);
  vi.mocked(authApi.requestMagicLink).mockResolvedValue({
    message: "If an eligible account exists, a sign-in link has been sent.",
  });
  vi.mocked(authApi.verifyMagicLink).mockResolvedValue(ownerSession);
  vi.mocked(authApi.logout).mockResolvedValue(undefined);
  window.history.replaceState({}, "", "/");
});

describe("client authentication shell", () => {
  it("bootstraps and renders the authenticated owner", async () => {
    renderApp("/");

    expect(
      await screen.findByRole("heading", { name: "You are securely signed in" }),
    ).toBeVisible();
    expect(screen.getByText("owner@clientflow.test")).toBeVisible();
    expect(screen.getByText("Workspace A")).toBeVisible();
  });

  it("redirects an unauthenticated principal to the accessible login form", async () => {
    vi.mocked(authApi.getSession).mockResolvedValue({ authenticated: false });
    renderApp("/");

    expect(await screen.findByRole("heading", { name: "Sign in to ClientFlow" })).toBeVisible();
    expect(screen.getByLabelText("Email address")).toHaveAttribute("type", "email");
  });

  it("routes a provisioned client to the project dashboard rather than owner controls", async () => {
    vi.mocked(authApi.getSession).mockResolvedValue({
      authenticated: true,
      clientProjects: [
        {
          clientId: "client-a",
          projectId: "project-a",
          role: "CLIENT",
          workspaceId: "workspace-a",
        },
      ],
      expiresAt: 1_800_000_000_000,
      kind: "CLIENT",
      user: { email: "client@clientflow.test", id: "client-user", name: "Synthetic Client" },
      workspaces: [],
    });
    renderApp("/");
    expect(await screen.findByRole("heading", { name: "Dashboard" })).toBeVisible();
  });

  it("shows the same check-email state after requesting a link", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.getSession).mockResolvedValue({ authenticated: false });
    renderApp("/login");

    await user.type(await screen.findByLabelText("Email address"), "owner@clientflow.test");
    await user.click(screen.getByRole("button", { name: "Email me a sign-in link" }));

    expect(await screen.findByRole("heading", { name: "Check your email" })).toBeVisible();
    expect(vi.mocked(authApi.requestMagicLink).mock.calls[0]?.[0]).toBe("owner@clientflow.test");
  });

  it("announces and focuses a failed sign-in request", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.getSession).mockResolvedValue({ authenticated: false });
    vi.mocked(authApi.requestMagicLink).mockRejectedValue(new Error("Unable to send a link."));
    renderApp("/login");

    await user.type(await screen.findByLabelText("Email address"), "owner@clientflow.test");
    await user.click(screen.getByRole("button", { name: "Email me a sign-in link" }));
    const error = await screen.findByRole("alert");
    expect(error).toHaveTextContent("Unable to send a link.");
    await waitFor(() => expect(error).toHaveFocus());
  });

  it("removes the token fragment, verifies once, and enters the owner session", async () => {
    const token = "a".repeat(43);
    window.history.replaceState({}, "", `/auth/verify#token=${token}`);
    renderApp("/auth/verify");

    expect(window.location.hash).toBe("");
    expect(
      await screen.findByRole("heading", { name: "You are securely signed in" }),
    ).toBeVisible();
    expect(authApi.verifyMagicLink).toHaveBeenCalledTimes(1);
    expect(vi.mocked(authApi.verifyMagicLink).mock.calls[0]?.[0]).toBe(token);
  });

  it("offers recovery for a missing or rejected verification token", async () => {
    const firstRender = renderApp("/auth/verify");
    expect(
      await screen.findByRole("heading", { name: "This sign-in link is invalid" }),
    ).toBeVisible();
    firstRender.unmount();

    vi.mocked(authApi.verifyMagicLink).mockRejectedValueOnce(new Error("Link expired."));
    window.history.replaceState({}, "", `/auth/verify#token=${"b".repeat(43)}`);
    renderApp("/auth/verify");
    expect(await screen.findByRole("alert")).toHaveTextContent("Link expired.");
  });

  it("revokes the session and returns to login", async () => {
    const user = userEvent.setup();
    renderApp("/");

    await user.click(await screen.findByRole("button", { name: "Sign out" }));
    await waitFor(() => expect(authApi.logout).toHaveBeenCalledTimes(1));
    expect(await screen.findByRole("heading", { name: "Sign in to ClientFlow" })).toBeVisible();
  });

  it("renders the fallback and lets a user return to the authenticated root", async () => {
    const user = userEvent.setup();
    renderApp("/synthetic-missing-route");

    expect(screen.getByRole("heading", { name: "This page does not exist" })).toBeVisible();
    await user.click(screen.getByRole("link", { name: "Return home" }));
    expect(
      await screen.findByRole("heading", { name: "You are securely signed in" }),
    ).toBeVisible();
  });
});
