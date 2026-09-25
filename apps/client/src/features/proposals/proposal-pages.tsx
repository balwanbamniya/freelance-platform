import {
  Badge,
  Button,
  EmptyState,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
} from "@clientflow/ui";
import {
  type ProposalCreateCommand,
  type ProposalUpdateCommand,
  proposalStatuses,
} from "@clientflow/validators";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type Dispatch, type SetStateAction, useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { dateInput, dateValue, ErrorMessage } from "../../lib/form";
import { useWorkspaceId } from "../auth/auth-query";
import { listLeads } from "../leads/lead-api";
import { OwnerGuard } from "../leads/owner-guard";
import {
  CollectionFiltersForm,
  CollectionPages,
  useCollectionControls,
} from "../owner-discovery/collection-controls";
import {
  createProposal,
  getProposal,
  listProposals,
  proposalKeys,
  reissueProposal,
  resendProposal,
  revokeProposal,
  sendProposal,
  updateProposal,
} from "./proposal-api";

type DraftMilestone = { description: string; dueDate: string; position: number; title: string };

function requiredDate(value: string) {
  const parsed = dateValue(value);
  if (!parsed) throw new Error("A validity date is required.");
  return parsed;
}

function lines(value: FormDataEntryValue | null) {
  return String(value ?? "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

function terms(form: HTMLFormElement, milestones: DraftMilestone[]) {
  const data = new FormData(form);
  return {
    title: String(data.get("title")),
    scope: String(data.get("scope")),
    deliverables: lines(data.get("deliverables")),
    assumptions: lines(data.get("assumptions")),
    timeline: String(data.get("timeline")),
    amountMinor: Number(data.get("amountMinor")),
    currency: String(data.get("currency")),
    revisionTerms: String(data.get("revisionTerms")),
    supportTerms: String(data.get("supportTerms")),
    validUntil: requiredDate(String(data.get("validUntil"))),
    milestones: milestones.map((milestone, position) => ({
      title: milestone.title,
      description: milestone.description.trim() || undefined,
      position,
      dueDate: dateValue(milestone.dueDate),
    })),
  };
}

function MilestoneEditor({
  milestones,
  setMilestones,
}: {
  milestones: DraftMilestone[];
  setMilestones: Dispatch<SetStateAction<DraftMilestone[]>>;
}) {
  return (
    <fieldset>
      <legend>Proposed milestones</legend>
      {milestones.map((milestone, index) => (
        <section className="detail-card" key={`${milestone.position}-${index}`}>
          <label htmlFor={`milestone-title-${index}`}>Milestone {index + 1} title</label>
          <Input
            id={`milestone-title-${index}`}
            onChange={(event) =>
              setMilestones((current) =>
                current.map((item, itemIndex) =>
                  itemIndex === index ? { ...item, title: event.target.value } : item,
                ),
              )
            }
            required
            value={milestone.title}
          />
          <label htmlFor={`milestone-description-${index}`}>Description</label>
          <Textarea
            id={`milestone-description-${index}`}
            maxLength={4000}
            onChange={(event) =>
              setMilestones((current) =>
                current.map((item, itemIndex) =>
                  itemIndex === index ? { ...item, description: event.target.value } : item,
                ),
              )
            }
            value={milestone.description}
          />
          <label htmlFor={`milestone-due-date-${index}`}>Due date</label>
          <Input
            id={`milestone-due-date-${index}`}
            onChange={(event) =>
              setMilestones((current) =>
                current.map((item, itemIndex) =>
                  itemIndex === index ? { ...item, dueDate: event.target.value } : item,
                ),
              )
            }
            type="date"
            value={milestone.dueDate}
          />
          <Button
            disabled={milestones.length === 1}
            onClick={() =>
              setMilestones((current) => current.filter((_, itemIndex) => itemIndex !== index))
            }
            type="button"
            variant="outline"
          >
            Remove milestone
          </Button>
        </section>
      ))}
      <Button
        onClick={() =>
          setMilestones((current) => [
            ...current,
            { title: "", description: "", dueDate: "", position: current.length },
          ])
        }
        type="button"
        variant="outline"
      >
        Add milestone
      </Button>
    </fieldset>
  );
}

function ProposalFields({
  defaultValue,
  milestones,
  setMilestones,
}: {
  defaultValue?: Awaited<ReturnType<typeof getProposal>>;
  milestones: DraftMilestone[];
  setMilestones: Dispatch<SetStateAction<DraftMilestone[]>>;
}) {
  return (
    <>
      <label htmlFor="proposal-title">Proposal title</label>
      <Input
        defaultValue={defaultValue?.title}
        id="proposal-title"
        maxLength={160}
        name="title"
        required
      />
      <label htmlFor="proposal-scope">Scope</label>
      <Textarea
        defaultValue={defaultValue?.scope}
        id="proposal-scope"
        maxLength={12000}
        name="scope"
        required
      />
      <label htmlFor="proposal-deliverables">Deliverables</label>
      <Textarea
        defaultValue={defaultValue?.deliverables.join("\n")}
        id="proposal-deliverables"
        name="deliverables"
        required
      />
      <label htmlFor="proposal-assumptions">Assumptions</label>
      <Textarea
        defaultValue={defaultValue?.assumptions.join("\n")}
        id="proposal-assumptions"
        name="assumptions"
        required
      />
      <label htmlFor="proposal-timeline">Timeline</label>
      <Textarea
        defaultValue={defaultValue?.timeline}
        id="proposal-timeline"
        maxLength={1000}
        name="timeline"
        required
      />
      <label htmlFor="proposal-amount">Amount in minor units</label>
      <Input
        defaultValue={defaultValue?.amountMinor}
        id="proposal-amount"
        min={1}
        name="amountMinor"
        required
        type="number"
      />
      <label htmlFor="proposal-currency">Currency</label>
      <Input
        defaultValue={defaultValue?.currency ?? "INR"}
        id="proposal-currency"
        maxLength={3}
        name="currency"
        required
      />
      <label htmlFor="proposal-revisions">Revision terms</label>
      <Textarea
        defaultValue={defaultValue?.revisionTerms}
        id="proposal-revisions"
        maxLength={4000}
        name="revisionTerms"
        required
      />
      <label htmlFor="proposal-support">Support terms</label>
      <Textarea
        defaultValue={defaultValue?.supportTerms}
        id="proposal-support"
        maxLength={4000}
        name="supportTerms"
        required
      />
      <label htmlFor="proposal-valid-until">Valid until</label>
      <Input
        defaultValue={dateInput(defaultValue?.validUntil)}
        id="proposal-valid-until"
        name="validUntil"
        required
        type="date"
      />
      <MilestoneEditor milestones={milestones} setMilestones={setMilestones} />
    </>
  );
}

function Proposals() {
  const currentWorkspaceId = useWorkspaceId();
  const controls = useCollectionControls();
  const queryClient = useQueryClient();
  const navigate = useNavigate();
  const [milestones, setMilestones] = useState<DraftMilestone[]>([
    { title: "", description: "", dueDate: "", position: 0 },
  ]);
  const proposals = useQuery({
    queryKey: proposalKeys.list(currentWorkspaceId, controls.filters, controls.cursor),
    queryFn: () => listProposals(currentWorkspaceId, controls.filters, controls.cursor),
    enabled: Boolean(currentWorkspaceId),
  });
  const leads = useQuery({
    queryKey: ["workspaces", currentWorkspaceId, "leads", "proposal-eligible"],
    // Only qualified and discovery leads can receive a proposal; fetch each status directly
    // rather than filtering one page of every lead.
    queryFn: async () => {
      const pages = await Promise.all(
        (["QUALIFIED", "DISCOVERY"] as const).map((status) =>
          listLeads(currentWorkspaceId, undefined, { status }, 100),
        ),
      );
      return { items: pages.flatMap((page) => page.items) };
    },
    enabled: Boolean(currentWorkspaceId),
  });
  const create = useMutation({
    mutationFn: (form: HTMLFormElement) => {
      const data = new FormData(form);
      return createProposal({
        workspaceId: currentWorkspaceId,
        inquiryId: String(data.get("inquiryId")),
        ...terms(form, milestones),
      } satisfies ProposalCreateCommand);
    },
    onSuccess: async (proposal) => {
      await queryClient.invalidateQueries({ queryKey: proposalKeys.lists(currentWorkspaceId) });
      navigate(`/admin/proposals/${proposal.id}`);
    },
  });
  if (proposals.isPending || leads.isPending) return <p role="status">Loading proposals…</p>;
  if (proposals.isError || leads.isError)
    return <p role="alert">{proposals.error?.message ?? leads.error?.message}</p>;
  const eligibleLeads = leads.data.items.filter(
    (lead) => lead.status === "QUALIFIED" || lead.status === "DISCOVERY",
  );
  return (
    <section className="admin-stack">
      <h1>Proposals</h1>
      <CollectionFiltersForm
        filters={controls.filters}
        onApply={controls.apply}
        statuses={proposalStatuses}
        label="Proposals"
      />
      <p>
        Draft terms for a qualified lead. Sending emails the prospect a secure link to review and
        accept.
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          create.mutate(event.currentTarget);
        }}
      >
        <label htmlFor="proposal-lead">Qualified or discovery lead</label>
        <select disabled={!eligibleLeads.length} id="proposal-lead" name="inquiryId" required>
          <option value="">Choose a lead</option>
          {eligibleLeads.map((lead) => (
            <option key={lead.id} value={lead.id}>
              {lead.contactName} · {lead.status}
            </option>
          ))}
        </select>
        <ProposalFields milestones={milestones} setMilestones={setMilestones} />
        <Button disabled={create.isPending || !eligibleLeads.length} type="submit">
          {create.isPending ? "Saving…" : "Create draft"}
        </Button>
        <ErrorMessage error={create.error} />
      </form>
      {proposals.data.items.length ? (
        <Table className="responsive-table">
          <TableHeader>
            <TableRow>
              <TableHead>Title</TableHead>
              <TableHead>Lead</TableHead>
              <TableHead>Status</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {proposals.data.items.map((proposal) => (
              <TableRow key={proposal.id}>
                <TableCell data-label="Title">
                  <Link to={`/admin/proposals/${proposal.id}`}>{proposal.title}</Link>
                </TableCell>
                <TableCell data-label="Lead">{proposal.lead.contactName}</TableCell>
                <TableCell data-label="Status">
                  <Badge>{proposal.status}</Badge>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      ) : (
        <EmptyState
          title={
            Object.keys(controls.filters).length ? "No matching proposals" : "No proposals yet"
          }
          description="Adjust filters or create a draft from a qualified lead."
        />
      )}
      <CollectionPages
        label="Proposal"
        page={controls.page}
        nextCursor={proposals.data.nextCursor}
        previous={controls.previous}
        next={controls.next}
      />
    </section>
  );
}

function ProposalDetail() {
  const { proposalId = "" } = useParams();
  const currentWorkspaceId = useWorkspaceId();
  const queryClient = useQueryClient();
  const proposal = useQuery({
    queryKey: proposalKeys.detail(currentWorkspaceId, proposalId),
    queryFn: () => getProposal(currentWorkspaceId, proposalId),
    enabled: Boolean(currentWorkspaceId && proposalId),
  });
  if (proposal.isPending) return <p role="status">Loading proposal…</p>;
  if (proposal.isError) return <p role="alert">{proposal.error.message}</p>;
  return (
    <ProposalDetailEditor
      key={proposal.data.id}
      item={proposal.data}
      workspaceId={currentWorkspaceId}
      queryClient={queryClient}
    />
  );
}

function ProposalDetailEditor({
  item,
  queryClient,
  workspaceId: currentWorkspaceId,
}: {
  item: Awaited<ReturnType<typeof getProposal>>;
  queryClient: ReturnType<typeof useQueryClient>;
  workspaceId: string;
}) {
  const [milestones, setMilestones] = useState<DraftMilestone[]>(
    item.milestones.map((milestone) => ({
      title: milestone.title,
      description: milestone.description ?? "",
      dueDate: dateInput(milestone.dueDate),
      position: milestone.position,
    })),
  );
  const update = useMutation({
    mutationFn: (form: HTMLFormElement) =>
      updateProposal(item.id, {
        workspaceId: currentWorkspaceId,
        ...terms(form, milestones),
      } satisfies ProposalUpdateCommand),
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({
          queryKey: proposalKeys.detail(currentWorkspaceId, item.id),
        }),
        queryClient.invalidateQueries({ queryKey: proposalKeys.lists(currentWorkspaceId) }),
      ]),
  });
  const editable = item.status === "DRAFT";
  const navigate = useNavigate();
  const action = useMutation<
    { deliveryFailed?: boolean; publicUrl?: string; revisionId?: string },
    Error,
    "send" | "resend" | "revoke" | "reissue"
  >({
    mutationFn: async (name) => {
      if (name === "send") return sendProposal(item.id, currentWorkspaceId);
      if (name === "resend") return resendProposal(item.id, currentWorkspaceId);
      if (name === "revoke") return revokeProposal(item.id, currentWorkspaceId).then(() => ({}));
      const revision = await reissueProposal(item.id, currentWorkspaceId);
      return { revisionId: revision.id };
    },
    onSuccess: async (result) => {
      if (result.revisionId) navigate(`/admin/proposals/${result.revisionId}`);
      await Promise.all([
        queryClient.invalidateQueries({
          queryKey: proposalKeys.detail(currentWorkspaceId, item.id),
        }),
        queryClient.invalidateQueries({ queryKey: proposalKeys.lists(currentWorkspaceId) }),
      ]);
    },
  });
  return (
    <section className="admin-stack">
      <Link to="/admin/proposals">← All proposals</Link>
      <h1>{item.title}</h1>
      <p>
        {item.status} · Revision {item.revisionNumber} · {item.lead.contactName}
      </p>
      {!editable ? (
        <p role="status">This proposal is immutable because it is no longer a draft.</p>
      ) : null}
      <form
        onSubmit={(event) => {
          event.preventDefault();
          update.mutate(event.currentTarget);
        }}
      >
        <fieldset className="contents" disabled={!editable}>
          <ProposalFields
            defaultValue={item}
            milestones={milestones}
            setMilestones={setMilestones}
          />
        </fieldset>
        {editable ? (
          <Button disabled={update.isPending} type="submit">
            {update.isPending ? "Saving…" : "Save draft"}
          </Button>
        ) : null}
        <ErrorMessage error={update.error} />
      </form>
      <section aria-label="Proposal delivery">
        {item.status === "DRAFT" ? (
          <Button disabled={action.isPending} onClick={() => action.mutate("send")}>
            Send proposal
          </Button>
        ) : null}
        {item.status === "SENT" ? (
          <>
            <Button
              disabled={action.isPending}
              onClick={() => action.mutate("resend")}
              variant="outline"
            >
              Resend proposal
            </Button>
            <Button
              disabled={action.isPending}
              onClick={() => action.mutate("revoke")}
              variant="outline"
            >
              Revoke proposal
            </Button>
            <Button disabled={action.isPending} onClick={() => action.mutate("reissue")}>
              Create revision
            </Button>
          </>
        ) : null}
        {item.status === "CHANGES_REQUESTED" ? (
          <Button disabled={action.isPending} onClick={() => action.mutate("reissue")}>
            Create revision
          </Button>
        ) : null}
        {action.data?.deliveryFailed ? (
          <p role="alert">
            The proposal was sent, but the email could not be delivered. Share the link below
            directly, or use “Resend proposal” (also retryable from Notification deliveries).
          </p>
        ) : null}
        {action.data?.publicUrl ? <ProposalLink url={action.data.publicUrl} /> : null}
        <ErrorMessage error={action.error} />
      </section>
    </section>
  );
}

function ProposalLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="admin-stack">
      <label htmlFor="proposal-public-link">Prospect review link</label>
      <Input
        id="proposal-public-link"
        onFocus={(event) => event.currentTarget.select()}
        readOnly
        value={url}
      />
      <div className="actions">
        <Button
          onClick={() =>
            void navigator.clipboard
              ?.writeText(url)
              .then(() => setCopied(true))
              .catch(() => setCopied(false))
          }
          type="button"
          variant="outline"
        >
          {copied ? "Copied" : "Copy link"}
        </Button>
      </div>
      <p className="field-help">
        Shown once for security. Resending creates a new link and the old one stops working.
      </p>
    </div>
  );
}

export function ProposalListPage() {
  return (
    <OwnerGuard>
      <Proposals />
    </OwnerGuard>
  );
}

export function ProposalDetailPage() {
  return (
    <OwnerGuard>
      <ProposalDetail />
    </OwnerGuard>
  );
}
