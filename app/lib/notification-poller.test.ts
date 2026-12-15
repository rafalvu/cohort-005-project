import { afterEach, beforeEach, expect, test, vi } from "vitest";
import {
  NOTIFICATION_POLL_INTERVAL_MS as EVERY,
  createNotificationPoller,
} from "./notification-poller";

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup(probe = vi.fn(async () => {})) {
  const onSuccess = vi.fn();
  const onError = vi.fn();
  const poller = createNotificationPoller({ probe, onSuccess, onError });
  return { probe, onSuccess, onError, poller };
}

test("polls every 30 seconds while visible", async () => {
  const { probe, onSuccess, poller } = setup();
  poller.start();
  await vi.advanceTimersByTimeAsync(EVERY * 2);
  expect(probe).toHaveBeenCalledTimes(2);
  expect(onSuccess).toHaveBeenCalledTimes(2);
});

test("pauses while hidden and refreshes immediately when visible again", async () => {
  const { probe, poller } = setup();
  poller.start();
  poller.setVisible(false);
  await vi.advanceTimersByTimeAsync(EVERY * 3);
  expect(probe).not.toHaveBeenCalled();
  poller.setVisible(true);
  await vi.advanceTimersByTimeAsync(0);
  expect(probe).toHaveBeenCalledTimes(1);
});

test("does not overlap requests", async () => {
  let release!: () => void;
  const probe = vi.fn(() => new Promise<void>((r) => (release = r)));
  const { poller } = setup(probe);
  poller.start();
  poller.refreshNow();
  poller.refreshNow();
  expect(probe).toHaveBeenCalledTimes(1);
  release();
});

test("stop discards in-flight results (sign-out)", async () => {
  let release!: () => void;
  const probe = vi.fn(() => new Promise<void>((r) => (release = r)));
  const { onSuccess, poller } = setup(probe);
  poller.start();
  poller.refreshNow();
  poller.stop();
  release();
  await vi.advanceTimersByTimeAsync(EVERY * 2);
  expect(onSuccess).not.toHaveBeenCalled();
  expect(probe).toHaveBeenCalledTimes(1);
});

test("restart for a new account discards the prior account's response", async () => {
  const releases: Array<() => void> = [];
  const probe = vi.fn(() => new Promise<void>((r) => releases.push(r)));
  const { onSuccess, poller } = setup(probe);
  poller.start();
  poller.refreshNow();
  poller.start();
  poller.refreshNow();
  expect(probe).toHaveBeenCalledTimes(2);
  releases[0]();
  await vi.advanceTimersByTimeAsync(0);
  expect(onSuccess).not.toHaveBeenCalled();
  releases[1]();
  await vi.advanceTimersByTimeAsync(0);
  expect(onSuccess).toHaveBeenCalledTimes(1);
});

test("reports failure, keeps polling, and recovers", async () => {
  const probe = vi
    .fn<() => Promise<void>>()
    .mockRejectedValueOnce(new Error("offline"))
    .mockResolvedValue(undefined);
  const { onError, onSuccess, poller } = setup(probe);
  poller.start();
  await vi.advanceTimersByTimeAsync(EVERY);
  expect(onError).toHaveBeenCalledTimes(1);
  await vi.advanceTimersByTimeAsync(EVERY);
  expect(onSuccess).toHaveBeenCalledTimes(1);
});
