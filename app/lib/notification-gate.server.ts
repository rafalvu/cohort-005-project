/**
 * Notifications are on for local development/demo and off elsewhere unless
 * CADENCE_NOTIFICATIONS_ENABLED says otherwise ("true" or "false" always wins).
 * Production must opt in explicitly, after the readiness checklist in
 * docs/notifications/readiness.md is satisfied.
 */
export function isNotificationsEnabled(): boolean {
  const flag = process.env.CADENCE_NOTIFICATIONS_ENABLED;
  if (flag === "true") return true;
  if (flag === "false") return false;
  return process.env.NODE_ENV === "development";
}
