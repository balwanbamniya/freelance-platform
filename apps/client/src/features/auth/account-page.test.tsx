import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AccountPage } from "./account-page";
import * as authApi from "./auth-api";

vi.mock("./auth-api", () => ({ getSession: vi.fn(), updateProfile: vi.fn() }));

const session = {
  authenticated: true as const,
  expiresAt: 4_000_000_000_000,
  kind: "CLIENT" as const,
  clientProjects: [{ clientId: "c", projectId: "p", role: "CLIENT" as const, workspaceId: "w" }],
  user: { id: "client-user", email: "client@example.test", name: "Jordan" },
  workspaces: [],
};

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(authApi.getSession).mockResolvedValue(session);
});

describe("account page", () => {
  it("renames the user and keeps the confirmation after the session refreshes", async () => {
    const user = userEvent.setup();
    vi.mocked(authApi.updateProfile).mockImplementation(async (name) => {
      vi.mocked(authApi.getSession).mockResolvedValue({
        ...session,
        user: { ...session.user, name },
      });
      return { user: { ...session.user, name } };
    });
    render(
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
      >
        <MemoryRouter>
          <AccountPage />
        </MemoryRouter>
      </QueryClientProvider>,
    );
    expect(await screen.findByText("Client")).toBeVisible();
    expect(screen.getByText("1 assigned project")).toBeVisible();
    const input = screen.getByLabelText("Display name");
    expect(screen.getByRole("button", { name: "Save name" })).toBeDisabled();
    await user.clear(input);
    await user.type(input, "Jordan Reyes");
    await user.click(screen.getByRole("button", { name: "Save name" }));
    await waitFor(() => expect(authApi.updateProfile).toHaveBeenCalledWith("Jordan Reyes"));
    expect(await screen.findByText("Your name was updated.")).toBeVisible();
    await waitFor(() => expect(authApi.getSession).toHaveBeenCalledTimes(2));
    expect(screen.getByText("Your name was updated.")).toBeVisible();
  });
});
