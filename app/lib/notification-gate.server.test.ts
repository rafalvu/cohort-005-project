import { afterEach, expect, it, vi } from "vitest";
import { isNotificationsEnabled } from "./notification-gate.server";

afterEach(() => vi.unstubAllEnvs());

it.each([
  ["development", undefined, true],
  ["production", undefined, false],
  ["test", undefined, false],
  ["production", "true", true],
  ["development", "false", false],
])("NODE_ENV=%s flag=%s -> %s", (nodeEnv, flag, expected) => {
  vi.stubEnv("NODE_ENV", nodeEnv);
  if (flag === undefined) delete process.env.CADENCE_NOTIFICATIONS_ENABLED;
  else vi.stubEnv("CADENCE_NOTIFICATIONS_ENABLED", flag);
  expect(isNotificationsEnabled()).toBe(expected);
});
