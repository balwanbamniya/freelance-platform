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
export type NotificationMessage = {
  idempotencyKey: string;
  recipient: string;
  resourcePath: string;
  template: string;
};

export interface EmailService {
  sendMagicLink(message: MagicLinkMessage): Promise<void>;
  sendProposalReady?(message: ProposalReadyMessage): Promise<void>;
  sendNotification?(message: NotificationMessage): Promise<void>;
}

export type SentEmail = MagicLinkMessage & { template: "magic-link" };

const notificationCopy: Record<string, { subject: string; text: string }> = {
  INQUIRY_CREATED: { subject: "New project inquiry", text: "A new inquiry is ready to review." },
  PROPOSAL_READY: { subject: "Proposal ready", text: "Your proposal is ready to review." },
  PROPOSAL_ACCEPTED: { subject: "Proposal accepted", text: "A proposal was accepted." },
  MILESTONE_READY: {
    subject: "Milestone ready for review",
    text: "A project milestone is ready for review.",
  },
  FILE_UPLOADED: { subject: "New project file", text: "A project file is ready." },
  COMMENT_CREATED: { subject: "New project comment", text: "A project comment is ready." },
  PROJECT_COMPLETED: { subject: "Project completed", text: "A project was completed." },
};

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
      async sendNotification(message: NotificationMessage) {
        messages.push({
          idempotencyKey: message.idempotencyKey,
          loginUrl: message.resourcePath,
          recipient: message.recipient,
          template: "magic-link",
        });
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
  async function sendNotification(message: NotificationMessage) {
    const copy = notificationCopy[message.template] ?? {
      subject: "ClientFlow update",
      text: "A project update is ready.",
    };
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      signal: AbortSignal.timeout(5_000),
      headers: {
        Authorization: `Bearer ${env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
        "Idempotency-Key": message.idempotencyKey,
        "User-Agent": "clientflow-api/1.0",
      },
      body: JSON.stringify({
        from: env.EMAIL_FROM,
        to: [message.recipient],
        subject: copy.subject,
        text: `${copy.text}\n\n${message.resourcePath}`,
        html: `<p>${copy.text}</p><p><a href="${escapeHtml(message.resourcePath)}">View update</a></p>`,
      }),
    });
    if (!response.ok) {
      await response.body?.cancel();
      throw new Error("EMAIL_DELIVERY_FAILED");
    }
    await response.body?.cancel();
  }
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
    sendNotification,
  };
}

function captureEmail(
  database: D1Database,
  input: {
    deliveryUrl: string;
    idempotencyKey: string;
    recipient: string;
    template: "magic-link" | "proposal-ready";
  },
) {
  if (!input.recipient.endsWith("@example.test")) {
    throw new Error("EMAIL_CAPTURE_RECIPIENT_FORBIDDEN");
  }
  return database
    .prepare(
      `INSERT INTO e2e_email_outbox
       (id,template,recipient_email,delivery_url,idempotency_key,created_at)
       VALUES (?,?,?,?,?,?)
       ON CONFLICT(idempotency_key) DO NOTHING`,
    )
    .bind(
      crypto.randomUUID(),
      input.template,
      input.recipient,
      input.deliveryUrl,
      input.idempotencyKey,
      Date.now(),
    )
    .run();
}

function createCaptureEmailService(env: Cloudflare.Env, database: D1Database): EmailService {
  async function maybeFail(recipient: string) {
    if (!env.EMAIL_CAPTURE_FAIL_RECIPIENT || recipient !== env.EMAIL_CAPTURE_FAIL_RECIPIENT) return;
    const result = await database
      .prepare(
        `INSERT INTO e2e_email_failures (recipient_email,failed_at)
         VALUES (?,?) ON CONFLICT(recipient_email) DO NOTHING`,
      )
      .bind(recipient, Date.now())
      .run();
    if (result.meta.changes === 1) throw new Error("EMAIL_DELIVERY_FAILED");
  }
  return {
    async sendMagicLink(message) {
      await maybeFail(message.recipient);
      await captureEmail(database, {
        deliveryUrl: message.loginUrl,
        idempotencyKey: message.idempotencyKey,
        recipient: message.recipient,
        template: "magic-link",
      });
    },
    async sendProposalReady(message) {
      await maybeFail(message.recipient);
      await captureEmail(database, {
        deliveryUrl: message.proposalUrl,
        idempotencyKey: message.idempotencyKey,
        recipient: message.recipient,
        template: "proposal-ready",
      });
    },
    async sendNotification(message) {
      await maybeFail(message.recipient);
      await captureEmail(database, {
        deliveryUrl: message.resourcePath,
        idempotencyKey: message.idempotencyKey,
        recipient: message.recipient,
        template: "magic-link",
      });
    },
  };
}

export function createConfiguredEmailService(
  env: Cloudflare.Env | { EMAIL_DELIVERY_MODE: "test" | "disabled" },
  database?: D1Database,
): EmailService {
  if (env.EMAIL_DELIVERY_MODE === "test") {
    return createTestEmailService().service;
  }
  if (env.EMAIL_DELIVERY_MODE === "capture") {
    if (!database) throw new Error("EMAIL_CAPTURE_DATABASE_REQUIRED");
    return createCaptureEmailService(env, database);
  }
  if (env.EMAIL_DELIVERY_MODE === "disabled") {
    const disabled = async () => {
      throw new Error("EMAIL_DELIVERY_DISABLED");
    };
    return {
      sendMagicLink: disabled,
      sendNotification: disabled,
      sendProposalReady: disabled,
    };
  }
  return createResendEmailService(env as Cloudflare.Env);
}
