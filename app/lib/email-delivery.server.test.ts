import { afterEach, expect, it, vi } from "vitest";
import { deliverAfterCommit } from "./email-delivery.server";
import * as mailer from "./mailer.server";

const email = { to: "buyer@example.com", subject: "s", body: "b" };
afterEach(() => vi.restoreAllMocks());

it("returns no warning on success", async () => {
  vi.spyOn(mailer, "sendEmail").mockResolvedValue();
  expect(await deliverAfterCommit(email, "refund-request:1")).toEqual({
    warning: null,
    code: null,
  });
});

it.each([
  ["rejected", "failed"],
  ["configuration", "failed"],
  ["timeout", "unconfirmed"],
] as const)(
  "%s never throws and logs only safe fields",
  async (category, code) => {
    vi.spyOn(mailer, "sendEmail").mockRejectedValue(
      new mailer.MailError(category)
    );
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await deliverAfterCommit(email, "refund-request:7");
    expect(result.code).toBe(code);
    if (category === "timeout")
      expect(result.warning).toContain("could not confirm");
    const logged = log.mock.calls.flat().join(" ");
    expect(logged).toContain("refund-request:7");
    expect(logged).toContain(category);
    expect(logged).not.toMatch(/buyer@example|\bb\b/);
  }
);

it("production without a token fails with a configuration error, not the outbox", async () => {
  vi.stubEnv("NODE_ENV", "production");
  vi.stubEnv("POSTMARK_SERVER_TOKEN", "");
  await expect(mailer.sendEmail(email)).rejects.toMatchObject({
    category: "configuration",
  });
  vi.unstubAllEnvs();
});

it("a Postmark timeout is categorised as timeout", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockRejectedValue(
        Object.assign(new Error("x"), { name: "TimeoutError" })
      )
  );
  await expect(mailer.postmarkTransport("t").send(email)).rejects.toMatchObject(
    { category: "timeout" }
  );
  vi.unstubAllGlobals();
});
