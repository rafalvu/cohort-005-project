import { MailError, sendEmail, type Email } from "~/lib/mailer.server";

export type DeliveryOutcome = {
  warning: string | null;
  code: "failed" | "unconfirmed" | null;
};

/**
 * One best-effort attempt after the source transaction commits. Never throws,
 * never retries. Logs only the source event and an error category.
 */
export async function deliverAfterCommit(
  email: Email,
  sourceEvent: string
): Promise<DeliveryOutcome> {
  try {
    await sendEmail(email);
    return { warning: null, code: null };
  } catch (error) {
    const category = error instanceof MailError ? error.category : "unknown";
    console.error(
      `[email] source=${sourceEvent} outcome=failed category=${category}`
    );
    return {
      code: category === "timeout" ? "unconfirmed" : "failed",
      warning:
        category === "timeout"
          ? "Your change was saved. The email notification timed out, so we could not confirm whether it was sent."
          : "Your change was saved, but the email notification could not be sent.",
    };
  }
}
