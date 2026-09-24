import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as authApi from "../auth/auth-api";
import * as leadApi from "../leads/lead-api";
import * as proposalApi from "./proposal-api";
import { ProposalListPage } from "./proposal-pages";

vi.mock("../auth/auth-api", () => ({ getSession: vi.fn() }));
vi.mock("../leads/lead-api", () => ({ listLeads: vi.fn() }));
vi.mock("./proposal-api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./proposal-api")>();
  return {
    ...actual,
    createProposal: vi.fn(),
    getProposal: vi.fn(),
    listProposals: vi.fn(),
    updateProposal: vi.fn(),
  };
});

const session = {
  authenticated: true as const,
  expiresAt: 1_800_000_000_000,
  kind: "OWNER" as const,
  clientProjects: [],
  user: { email: "owner@clientflow.test", id: "owner", name: "Owner" },
  workspaces: [
    {
      id: "11111111-1111-4111-8111-111111111111",
      name: "Workspace",
      role: "OWNER" as const,
      slug: "workspace",
    },
  ],
};

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/admin/proposals"]}>
        <Routes>
          <Route path="/admin/proposals" Component={ProposalListPage} />
          <Route path="/admin/proposals/:proposalId" element={<h1>Proposal detail</h1>} />
          <Route path="/login" element={<h1>Login</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.mocked(authApi.getSession).mockResolvedValue(session);
  vi.mocked(leadApi.listLeads).mockImplementation(
    async (_workspaceId, _cursor, filters) =>
      ({
        items:
          filters?.status === "QUALIFIED"
            ? [
                {
                  id: "22222222-2222-4222-8222-222222222222",
                  contactName: "Ada",
                  status: "QUALIFIED",
                },
              ]
            : [],
        nextCursor: null,
      }) as never,
  );
  vi.mocked(proposalApi.listProposals).mockResolvedValue({ items: [], nextCursor: null } as never);
  vi.mocked(proposalApi.createProposal).mockResolvedValue({ id: "proposal-id" } as never);
});

describe("owner proposal pages", () => {
  it("renders a guarded empty proposal list and eligible lead selector", async () => {
    renderPage();
    expect(await screen.findByRole("heading", { name: "Proposals" })).toBeVisible();
    expect(screen.getByText("No proposals yet")).toBeVisible();
    expect(screen.getByRole("option", { name: "Ada · QUALIFIED" })).toBeVisible();
  });

  it("passes selected owner filters to the proposal query", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByText("No proposals yet");
    await user.type(screen.getByLabelText("Search proposals"), "Website");
    await user.selectOptions(screen.getByLabelText("Status"), "DRAFT");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    await waitFor(() =>
      expect(proposalApi.listProposals).toHaveBeenCalledWith(
        session.workspaces[0]?.id,
        { search: "Website", status: "DRAFT" },
        undefined,
      ),
    );
  });

  it("submits a structured draft and refreshes the proposal list", async () => {
    const user = userEvent.setup();
    renderPage();
    await screen.findByRole("heading", { name: "Proposals" });
    await user.selectOptions(
      screen.getByLabelText("Qualified or discovery lead"),
      "22222222-2222-4222-8222-222222222222",
    );
    await user.type(screen.getByLabelText("Proposal title"), "Website redesign");
    await user.type(screen.getByLabelText("Scope"), "Design and implement a modern website.");
    await user.type(screen.getByLabelText("Deliverables"), "Design\nImplementation");
    await user.type(screen.getByLabelText("Assumptions"), "Copy is supplied.");
    await user.type(screen.getByLabelText("Timeline"), "Six weeks");
    await user.type(screen.getByLabelText("Amount in minor units"), "500000");
    await user.type(screen.getByLabelText("Revision terms"), "Two revision rounds.");
    await user.type(screen.getByLabelText("Support terms"), "Thirty days support.");
    await user.type(screen.getByLabelText("Valid until"), "2030-01-01");
    await user.type(screen.getByLabelText("Milestone 1 title"), "Launch");
    await user.click(screen.getByRole("button", { name: "Create draft" }));
    expect(await screen.findByRole("heading", { name: "Proposal detail" })).toBeVisible();
    expect(proposalApi.createProposal).toHaveBeenCalledWith(
      expect.objectContaining({
        inquiryId: "22222222-2222-4222-8222-222222222222",
        milestones: [expect.objectContaining({ position: 0, title: "Launch" })],
        workspaceId: "11111111-1111-4111-8111-111111111111",
      }),
    );
  });

  it("shows a query failure without rendering a create form", async () => {
    vi.mocked(proposalApi.listProposals).mockRejectedValue(new Error("Proposal API unavailable."));
    renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("Proposal API unavailable.");
    expect(screen.queryByRole("button", { name: "Create draft" })).not.toBeInTheDocument();
  });
});
