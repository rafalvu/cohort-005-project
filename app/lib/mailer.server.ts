import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// ─── Transactional email ───
// Postmark delivers every email when POSTMARK_SERVER_TOKEN is set. Without a
// token (local dev, tests) each message is written to .outbox/ as a JSON file
// instead, so it can be read without sending anything.

export type Email = {
  to: string;
  subject: string;
  body: string;
};

export type MailErrorCategory =
  "configuration" | "rejected" | "timeout" | "transport";

/** Carries only a category and optional status: never recipients or bodies. */
export class MailError extends Error {
  constructor(
    readonly category: MailErrorCategory,
    readonly status?: number
  ) {
    super(`Email failed: ${category}${status ? ` (${status})` : ""}`);
    this.name = "MailError";
  }
}

const POSTMARK_TIMEOUT_MS = 10_000;

export interface MailTransport {
  send(email: Email): Promise<void>;
}

const FROM_ADDRESS = "Cadence <hello@cadence.dev>";

export function postmarkTransport(serverToken: string): MailTransport {
  return {
    async send(email) {
      let response: Response;
      try {
        response = await fetch("https://api.postmarkapp.com/email", {
          method: "POST",
          headers: {
            Accept: "application/json",
            "Content-Type": "application/json",
            "X-Postmark-Server-Token": serverToken,
          },
          body: JSON.stringify({
            From: FROM_ADDRESS,
            To: email.to,
            Subject: email.subject,
            TextBody: email.body,
            MessageStream: "outbound",
          }),
          signal: AbortSignal.timeout(POSTMARK_TIMEOUT_MS),
        });
      } catch (error) {
        const name = (error as Error | undefined)?.name;
        throw new MailError(
          name === "TimeoutError" || name === "AbortError"
            ? "timeout"
            : "transport"
        );
      }

      if (!response.ok) throw new MailError("rejected", response.status);
    },
  };
}

export function outboxTransport(directory: string): MailTransport {
  return {
    async send(email) {
      mkdirSync(directory, { recursive: true });
      const file = join(directory, `${Date.now()}-${email.to}.json`);
      writeFileSync(
        file,
        JSON.stringify({ from: FROM_ADDRESS, ...email }, null, 2)
      );
    },
  };
}

function defaultTransport(): MailTransport {
  const token = process.env.POSTMARK_SERVER_TOKEN;
  if (token) return postmarkTransport(token);
  // Production never falls back to the development outbox.
  if (process.env.NODE_ENV === "production")
    return {
      async send() {
        throw new MailError("configuration");
      },
    };
  return outboxTransport(".outbox");
}

export async function sendEmail(
  email: Email,
  transport: MailTransport = defaultTransport()
): Promise<void> {
  await transport.send(email);
}
