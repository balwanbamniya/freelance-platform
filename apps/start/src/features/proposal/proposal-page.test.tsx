import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProposalPage } from "./proposal-page";

const api = vi.hoisted(() => ({
  acceptProposal: vi.fn(),
  declineProposal: vi.fn(),
  getPublicProposal: vi.fn(),
  requestChanges: vi.fn(),
}));

vi.mock("./proposal-api", () => api);
vi.mock("../inquiry/turnstile-widget", () => ({
  TurnstileWidget: ({ action, onToken }: { action: string; onToken(token: string): void }) => (
    <button type="button" onClick={() => onToken(`verified-${action}`)}>
      Verify {action}
    </button>
  ),
}));

const active = {
  state: "ACTIVE" as const,
  title: "ClientFlow proposal",
  scope: "A secure proposal experience.",
  deliverables: ["Proposal portal"],
  assumptions: ["Prompt feedback"],
  timeline: "Four weeks",
  amountMinor: 250000,
  currency: "USD",
  revisionTerms: "Two rounds",
  supportTerms: "Thirty days",
  validUntil: Date.now() + 86_400_000,
  milestones: [{ title: "Review", description: null, position: 0, dueDate: null }],
};

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/proposal/synthetic-token"]}>
        <Routes>
          <Route path="proposal/:token" Component={ProposalPage} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  api.getPublicProposal.mockResolvedValue(active);
  api.requestChanges.mockResolvedValue({ state: "CHANGES_REQUESTED" });
  api.declineProposal.mockResolvedValue({ state: "DECLINED" });
  api.acceptProposal.mockResolvedValue({
    state: "CONVERTED",
    projectId: "project",
    onboarding: { state: "SENT" },
  });
});

describe("public proposal page", () => {
  it.each([
    ["UNAVAILABLE", "Proposal unavailable"],
    ["EXPIRED", "Proposal expired"],
    ["CHANGES_REQUESTED", "Changes requested"],
    ["DECLINED", "Proposal declined"],
  ])("renders the %s lifecycle state", async (state, heading) => {
    api.getPublicProposal.mockResolvedValue({ state });
    renderPage();
    expect(await screen.findByRole("heading", { name: heading })).toBeInTheDocument();
  });

  it("uses action-specific bot verification for change requests and declines", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("heading", { name: active.title });

    await user.type(screen.getByLabelText("What should change?"), "Please add a handoff workshop.");
    await user.click(screen.getByRole("button", { name: "Verify proposal_request_changes" }));
    await user.click(screen.getByRole("button", { name: "Request changes" }));
    await waitFor(() =>
      expect(api.requestChanges).toHaveBeenCalledWith(
        "synthetic-token",
        "Please add a handoff workshop.",
        "verified-proposal_request_changes",
      ),
    );

    await user.click(screen.getByRole("button", { name: "Prepare to decline" }));
    await user.click(screen.getByRole("button", { name: "Verify proposal_decline" }));
    await user.click(screen.getByRole("button", { name: "Decline proposal" }));
    await waitFor(() =>
      expect(api.declineProposal).toHaveBeenCalledWith(
        "synthetic-token",
        "verified-proposal_decline",
      ),
    );
  });

  it("accepts only after action-specific bot verification and shows onboarding guidance", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("heading", { name: active.title });
    await user.click(screen.getByRole("button", { name: "Verify proposal_accept" }));
    await user.click(screen.getByRole("button", { name: "Accept proposal" }));
    await waitFor(() =>
      expect(api.acceptProposal).toHaveBeenCalledWith(
        "synthetic-token",
        "verified-proposal_accept",
      ),
    );
    expect(await screen.findByText(/Check your email to sign in/i)).toBeInTheDocument();
  });
});
