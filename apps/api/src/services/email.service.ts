export type MagicLinkMessage = {
  idempotencyKey: string;
  loginUrl: string;
  recipient: string;
};
export type ProposalReadyMessage = {
  idempotencyKey: string;
  proposalUrl: string;
  recipient: string;
  title: string;
};

export interface EmailService {
  sendMagicLink(message: MagicLinkMessage): Promise<void>;
  sendProposalReady?(message: ProposalReadyMessage): Promise<void>;
}

export type SentEmail = MagicLinkMessage & { template: "magic-link" };

export function createTestEmailService() {
  const messages: SentEmail[] = [];
  const proposalMessages: (ProposalReadyMessage & { template: "proposal-ready" })[] = [];

  return {
    messages,
    proposalMessages,
    service: {
      async sendMagicLink(message: MagicLinkMessage) {
        messages.push({ ...message, template: "magic-link" });
      },
      async sendProposalReady(message: ProposalReadyMessage) {
        proposalMessages.push({ ...message, template: "proposal-ready" });
      },
    } satisfies EmailService,
  };
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

export function createResendEmailService(env: Cloudflare.Env): EmailService {
  return {
    async sendMagicLink(message) {
      const escapedLoginUrl = escapeHtml(message.loginUrl);
      const response = await fetch("https://api.resend.com/emails", {
        body: JSON.stringify({
          from: env.EMAIL_FROM,
          html: `<p>Use this secure link to sign in to ClientFlow:</p><p><a href="${escapedLoginUrl}">Sign in to ClientFlow</a></p><p>This link expires in 15 minutes and can be used once.</p>`,
          subject: "Sign in to ClientFlow",
          text: `Use this secure link to sign in to ClientFlow:\n\n${message.loginUrl}\n\nThis link expires in 15 minutes and can be used once.`,
          to: [message.recipient],
        }),
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
          "Idempotency-Key": message.idempotencyKey,
          "User-Agent": "clientflow-api/1.0",
        },
        method: "POST",
        signal: AbortSignal.timeout(5_000),
      });

      if (!response.ok) {
        await response.body?.cancel();
        throw new Error("EMAIL_DELIVERY_FAILED");
      }

      await response.body?.cancel();
    },
    async sendProposalReady(message) {
      const escapedUrl = escapeHtml(message.proposalUrl);
      const response = await fetch("https://api.resend.com/emails", {
        body: JSON.stringify({
          from: env.EMAIL_FROM,
          html: `<p>Your proposal is ready to review:</p><p><a href="${escapedUrl}">${escapeHtml(message.title)}</a></p>`,
          subject: `Proposal ready: ${message.title}`,
          text: `Your proposal is ready to review:\n\n${message.proposalUrl}`,
          to: [message.recipient],
        }),
        headers: {
          Authorization: `Bearer ${env.RESEND_API_KEY}`,
          "Content-Type": "application/json",
          "Idempotency-Key": message.idempotencyKey,
          "User-Agent": "clientflow-api/1.0",
        },
        method: "POST",
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) {
        await response.body?.cancel();
        throw new Error("EMAIL_DELIVERY_FAILED");
      }
      await response.body?.cancel();
    },
  };
}

export function createConfiguredEmailService(env: Cloudflare.Env): EmailService {
  if (env.EMAIL_DELIVERY_MODE === "test") {
    return createTestEmailService().service;
  }
  return createResendEmailService(env);
}
