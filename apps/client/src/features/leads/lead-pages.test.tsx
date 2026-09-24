import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import * as authApi from "../auth/auth-api";
import * as leadApi from "./lead-api";
import { LeadDetailPage } from "./lead-detail-page";
import { LeadListPage } from "./lead-list-page";

vi.mock("../auth/auth-api", () => ({ getSession: vi.fn() }));
vi.mock("./lead-api", () => ({
  listLeads: vi.fn(),
  getLead: vi.fn(),
  leadActivity: vi.fn(),
  changeLeadStatus: vi.fn(),
}));

const session = {
  authenticated: true as const,
  expiresAt: 4_000_000_000_000,
  kind: "OWNER" as const,
  clientProjects: [],
  user: { id: "owner", email: "owner@test.invalid", name: "Owner" },
  workspaces: [{ id: "workspace-a", name: "A", slug: "a", role: "OWNER" as const }],
};
const detail = {
  id: "lead-a",
  contactName: "Ada Lovelace",
  contactEmail: "ada@example.test",
  company: "Engines",
  projectType: "web-application",
  budgetRange: "5k-10k",
  timeline: "flexible",
  status: "INQUIRY" as const,
  createdAt: 1,
  updatedAt: 1,
  score: {
    points: 4,
    complexity: "MEDIUM" as const,
    suggestedEngagement: "4-6 weeks" as const,
    reasons: ["Authentication adds work."],
  },
  brief: {
    projectSummary: "A detailed synthetic project brief.",
    requirements: ["user-accounts"],
    integrations: [],
    designReadiness: "ready",
    requiresAuthentication: true,
    requiresPayments: false,
    existingUrl: null,
    referenceUrls: [],
  },
  allowedNextStatuses: ["QUALIFIED", "DISQUALIFIED", "LOST"] as const,
  activity: [
    {
      id: "event-a",
      actorType: "PUBLIC" as const,
      eventType: "INQUIRY_CREATED",
      metadata: {},
      createdAt: 1,
    },
  ],
};

function renderRoute(path: string, element: React.ReactNode) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[path]}>
        <Routes>
          <Route path="/admin/leads" element={element} />
          <Route path="/admin/leads/:leadId" element={element} />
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
  vi.mocked(leadApi.leadActivity).mockResolvedValue({ items: [], nextCursor: null });
});

describe("owner lead pages", () => {
  it("renders loading then an empty lead collection", async () => {
    vi.mocked(leadApi.listLeads).mockResolvedValue({ items: [], nextCursor: null });
    renderRoute("/admin/leads", <LeadListPage />);
    expect(screen.getByRole("status")).toHaveTextContent("Checking your secure session");
    expect(await screen.findByText("No leads yet")).toBeVisible();
  });

  it("renders lead summaries and an API error recovery action", async () => {
    vi.mocked(leadApi.listLeads).mockRejectedValueOnce(new Error("Synthetic failure"));
    renderRoute("/admin/leads", <LeadListPage />);
    expect(await screen.findByRole("alert")).toHaveTextContent("Synthetic failure");
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });

  it("filters a collection and resets its cursor when filters change", async () => {
    const user = userEvent.setup();
    vi.mocked(leadApi.listLeads).mockImplementation(
      async (_workspace, cursor, _filters) =>
        ({
          items: cursor
            ? []
            : [
                {
                  id: "lead-a",
                  contactName: "Ada",
                  company: null,
                  projectType: "website",
                  score: { complexity: "LOW" },
                  status: "QUALIFIED",
                },
              ],
          nextCursor: cursor ? null : "next-cursor",
        }) as never,
    );
    renderRoute("/admin/leads", <LeadListPage />);
    expect(await screen.findByText(/Ada/)).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Next" }));
    await waitFor(() =>
      expect(leadApi.listLeads).toHaveBeenCalledWith("workspace-a", "next-cursor", {}),
    );
    await user.type(screen.getByLabelText("Search leads"), "Ada");
    await user.selectOptions(screen.getByLabelText("Status"), "QUALIFIED");
    await user.click(screen.getByRole("button", { name: "Apply filters" }));
    await waitFor(() =>
      expect(leadApi.listLeads).toHaveBeenCalledWith("workspace-a", undefined, {
        search: "Ada",
        status: "QUALIFIED",
      }),
    );
    expect(screen.getByText("Page 1")).toBeVisible();
  });

  it("shows the brief and qualifies with scoped cache refresh", async () => {
    const user = userEvent.setup();
    vi.mocked(leadApi.getLead).mockResolvedValue(detail);
    vi.mocked(leadApi.changeLeadStatus).mockResolvedValue({
      ...detail,
      status: "QUALIFIED",
      allowedNextStatuses: ["DISCOVERY", "LOST"],
    });
    const client = renderRoute("/admin/leads/lead-a", <LeadDetailPage />);
    expect(await screen.findByRole("heading", { name: "Ada Lovelace" })).toBeVisible();
    expect(screen.getByText("4/10 · MEDIUM")).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Qualify" }));
    await waitFor(() =>
      expect(leadApi.changeLeadStatus).toHaveBeenCalledWith("workspace-a", "lead-a", "QUALIFIED"),
    );
    expect(await screen.findByRole("status")).toHaveTextContent("Lead status updated");
    expect(
      client.getQueryData(["workspaces", "workspace-a", "leads", "detail", "lead-a"]),
    ).toMatchObject({ status: "QUALIFIED" });
  });

  it("redirects a client principal away from owner leads", async () => {
    vi.mocked(authApi.getSession).mockResolvedValue({
      ...session,
      clientProjects: [],
      kind: "CLIENT",
      workspaces: [],
    });
    renderRoute("/admin/leads", <LeadListPage />);
    expect(await screen.findByRole("heading", { name: "Login" })).toBeVisible();
    expect(leadApi.listLeads).not.toHaveBeenCalled();
  });
});
