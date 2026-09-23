import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";
import { DemoPage } from "./demo-page";

vi.mock("./demo-api", () => ({
  getDemoOverview: vi.fn().mockResolvedValue({
    workspace: { name: "Synthetic workspace", ownerName: "Avery Morgan" },
    client: { name: "River Chen", company: "Harbor & Pine" },
    project: { name: "Synthetic portal", description: "A synthetic project", status: "ACTIVE" },
    proposal: {
      title: "Synthetic proposal",
      status: "CONVERTED",
      timeline: "4-6 weeks",
      amountMinor: 780000,
      currency: "USD",
    },
    conversion: { completedAt: 1768089600000 },
    milestones: [{ title: "Review", status: "READY_FOR_REVIEW" }],
    files: [{ name: "synthetic-notes.txt", contentType: "text/plain", size: 24 }],
    activity: [{ eventType: "PROJECT_CREATED", createdAt: 1768089600000 }],
  }),
}));

function renderPage() {
  return render(
    <QueryClientProvider
      client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}
    >
      <MemoryRouter>
        <DemoPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

describe("public demo page", () => {
  it("explains the synthetic read-only journey without mutation controls", async () => {
    renderPage();
    expect(
      await screen.findByRole("heading", { name: "A safe, read-only ClientFlow journey." }),
    ).toBeVisible();
    expect(
      screen.getByText(
        /actions, email, sign-in, downloads and production access are deliberately disabled/i,
      ),
    ).toBeVisible();
    expect(screen.getByText("Synthetic proposal")).toBeVisible();
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });

  it("keeps the real inquiry route keyboard reachable", async () => {
    const user = userEvent.setup();
    renderPage();
    const inquiry = await screen.findByRole("link", { name: "Start a real project inquiry" });
    await user.tab();
    expect(inquiry).toHaveFocus();
  });
});
