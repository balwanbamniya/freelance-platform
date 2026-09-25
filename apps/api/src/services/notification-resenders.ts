import { reissueClientInvite } from "./client-access.service";
import type { EmailService } from "./email.service";
import type { NotificationResenders } from "./notification.service";
import { resendProposal } from "./proposal.service";

export function proposalPublicUrl(startOrigin: string, token: string) {
  return new URL(`/proposal/${token}`, startOrigin).toString();
}

export async function emailProposalLink(input: {
  emailService: EmailService;
  proposal: { id: string; sentAt?: number | null; title: string };
  recipient: string;
  url: string;
}) {
  if (!input.emailService.sendProposalReady) throw new Error("EMAIL_DELIVERY_FAILED");
  await input.emailService.sendProposalReady({
    idempotencyKey: `proposal/${input.proposal.id}/${input.proposal.sentAt ?? Date.now()}`,
    proposalUrl: input.url,
    recipient: input.recipient,
    title: input.proposal.title,
  });
}

/** Retry handlers that mint a fresh secret link for each resend; old links stop working. */
export function createNotificationResenders(input: {
  actorUserId: string;
  clientOrigin: string;
  database: D1Database;
  emailService: EmailService;
  generateToken: () => string;
  now: number;
  secret: string;
  startOrigin: string;
  workspaceId: string;
}): NotificationResenders {
  return {
    PROPOSAL_READY: async (row) => {
      if (!row.subject_id) throw new Error("EMAIL_DELIVERY_FAILED");
      const result = await resendProposal({
        actorUserId: input.actorUserId,
        database: input.database,
        now: input.now,
        proposalId: row.subject_id,
        workspaceId: input.workspaceId,
      });
      await emailProposalLink({
        emailService: input.emailService,
        proposal: result.proposal,
        recipient: result.recipient,
        url: proposalPublicUrl(input.startOrigin, result.token),
      });
    },
    CLIENT_ACCESS_INVITE: async (row) => {
      if (!row.subject_id || !row.project_id) throw new Error("EMAIL_DELIVERY_FAILED");
      await reissueClientInvite({
        clientId: row.subject_id,
        clientOrigin: input.clientOrigin,
        database: input.database,
        email: row.recipient_email,
        emailService: input.emailService,
        generateId: () => crypto.randomUUID(),
        generateToken: input.generateToken,
        now: input.now,
        projectId: row.project_id,
        secret: input.secret,
        workspaceId: input.workspaceId,
      });
    },
  };
}
