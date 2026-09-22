import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as authApi from "../auth/auth-api";
import * as notificationApi from "./notification-api";
import { NotificationPage } from "./notification-page";

vi.mock("../auth/auth-api", () => ({ getSession: vi.fn() }));
vi.mock("./notification-api", () => ({
  listNotifications: vi.fn(),
  retryNotification: vi.fn(),
}));

const session = {
  authenticated: true as const,
  expiresAt: 4_000_000_000_000,
  kind: "OWNER" as const,
  clientProjects: [],
  user: { id: "owner", email: "owner@example.test", name: "Owner" },
  workspaces: [{ id: "workspace", name: "Workspace", role: "OWNER" as const, slug: "workspace" }],
};

function renderPage() {
  render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter initialEntries={["/admin/notifications"]}>
        <Routes>
          <Route path="/admin/notifications" Component={NotificationPage} />
          <Route path="/login" element={<h1>Login</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(authApi.getSession).mockResolvedValue(session);
  vi.mocked(notificationApi.listNotifications).mockResolvedValue([
    {
      id: "delivery",
      recipientEmail: "c*****@example.test",
      template: "FILE_UPLOADED",
      resourcePath: "https://client.example.test/projects/project/files",
      state: "FAILED",
      attemptCount: 1,
      lastAttemptAt: 1,
      sentAt: null,
      failureCode: "EMAIL_DELIVERY_FAILED",
      createdAt: 1,
    },
  ] as never);
  vi.mocked(notificationApi.retryNotification).mockResolvedValue({ state: "SENT" } as never);
});

describe("notification diagnostics", () => {
  it("shows safe failure details and refreshes after retry", async () => {
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByRole("heading", { name: "Notification deliveries" })).toBeVisible();
    expect(await screen.findByText("Diagnosis: EMAIL_DELIVERY_FAILED")).toBeVisible();
    expect(screen.getByText((content) => content.includes("c*****@example.test"))).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Retry delivery" }));
    expect(notificationApi.retryNotification).toHaveBeenCalledWith("workspace", "delivery");
  });

  it("renders a useful empty state", async () => {
    vi.mocked(notificationApi.listNotifications).mockResolvedValue([] as never);
    renderPage();
    expect(await screen.findByText("No notification deliveries yet.")).toBeVisible();
  });
});
