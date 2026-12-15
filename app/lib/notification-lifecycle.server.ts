import { and, asc, eq, gt, inArray, lte, type SQL } from "drizzle-orm";
import type { BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "~/db/schema";
import {
  comments,
  coupons,
  courses,
  enrollments,
  lessons,
  modules,
  notifications,
  purchases,
  refunds,
  teamMembers,
  TeamMemberRole,
  UserRole,
  users,
} from "~/db/schema";

type Db = BetterSQLite3Database<typeof schema>;
type NotificationRow = typeof notifications.$inferSelect;

export const NOTIFICATION_RETENTION_DAYS = 90;
const CLEANUP_BATCH = 200;

/** Rows created at or before this instant are expired (exactly 90 days is expired). */
export function retentionCutoff(now = new Date()) {
  return new Date(
    now.getTime() - NOTIFICATION_RETENTION_DAYS * 86400000
  ).toISOString();
}

export function notRetentionExpired(now = new Date()) {
  return gt(notifications.createdAt, retentionCutoff(now));
}

/**
 * Persistent (request-independent) access. Country/PPP restrictions are
 * transient and deliberately excluded: they must hide, never delete.
 */
function hasPersistentAccess(db: Db, row: NotificationRow): boolean {
  const user = db
    .select()
    .from(users)
    .where(eq(users.id, row.recipientId))
    .get();
  if (!user) return false;

  if (
    row.kind === "seat_claimed" &&
    row.teamId !== null &&
    row.seatId !== null
  ) {
    const membership = db
      .select({ userId: teamMembers.userId })
      .from(teamMembers)
      .where(
        and(
          eq(teamMembers.teamId, row.teamId),
          eq(teamMembers.userId, row.recipientId),
          eq(teamMembers.role, TeamMemberRole.Admin)
        )
      )
      .get();
    const seat = db
      .select({ redeemedAt: coupons.redeemedAt })
      .from(coupons)
      .where(and(eq(coupons.id, row.seatId), eq(coupons.teamId, row.teamId)))
      .get();
    return !!membership && !!seat?.redeemedAt;
  }

  if (row.refundRequestId !== null && row.purchaseId !== null) {
    const refund = db
      .select({ id: refunds.id })
      .from(refunds)
      .where(
        and(
          eq(refunds.id, row.refundRequestId),
          eq(refunds.purchaseId, row.purchaseId)
        )
      )
      .get();
    const purchase = db
      .select({ userId: purchases.userId })
      .from(purchases)
      .where(eq(purchases.id, row.purchaseId))
      .get();
    if (!refund || !purchase) return false;
    if (row.kind === "refund_requested") return user.role === UserRole.Admin;
    return purchase.userId === row.recipientId;
  }

  if (
    (row.kind !== "question_created" && row.kind !== "reply_created") ||
    row.questionId === null ||
    row.lessonId === null
  )
    return false;
  const question = db
    .select()
    .from(comments)
    .where(
      and(eq(comments.id, row.questionId), eq(comments.lessonId, row.lessonId))
    )
    .get();
  if (
    !question ||
    question.parentId !== null ||
    (row.kind === "question_created" && question.deletedAt)
  )
    return false;
  if (row.kind === "reply_created") {
    const reply =
      row.replyId === null
        ? null
        : db
            .select()
            .from(comments)
            .where(
              and(
                eq(comments.id, row.replyId),
                eq(comments.parentId, question.id),
                eq(comments.lessonId, row.lessonId)
              )
            )
            .get();
    if (!reply || reply.deletedAt) return false;
  }
  const course = db
    .select({ id: courses.id, instructorId: courses.instructorId })
    .from(lessons)
    .innerJoin(modules, eq(modules.id, lessons.moduleId))
    .innerJoin(courses, eq(courses.id, modules.courseId))
    .where(eq(lessons.id, row.lessonId))
    .get();
  if (!course) return false;
  if (user.role === UserRole.Admin || course.instructorId === user.id)
    return true;
  return !!db
    .select({ id: enrollments.id })
    .from(enrollments)
    .where(
      and(eq(enrollments.userId, user.id), eq(enrollments.courseId, course.id))
    )
    .get();
}

export type NotificationScope = {
  recipientIds?: readonly number[];
  questionId?: number;
  replyId?: number;
};

/**
 * Deletes Notifications the recipient can no longer persistently reach.
 * Call proactively, inside the mutating transaction where there is one, with
 * the narrowest scope that covers the change. Rows still reachable through
 * another capacity are kept. Deleted history is never recreated.
 */
export function pruneInaccessibleNotifications(
  db: Db,
  scope: NotificationScope
) {
  const filters: SQL[] = [];
  if (scope.recipientIds) {
    if (scope.recipientIds.length === 0) return 0;
    filters.push(inArray(notifications.recipientId, [...scope.recipientIds]));
  }
  if (scope.questionId !== undefined)
    filters.push(eq(notifications.questionId, scope.questionId));
  if (scope.replyId !== undefined)
    filters.push(eq(notifications.replyId, scope.replyId));
  const stale = db
    .select()
    .from(notifications)
    .where(and(...filters))
    .all()
    .filter((row) => !hasPersistentAccess(db, row))
    .map((row) => row.id);
  for (let i = 0; i < stale.length; i += 500)
    db.delete(notifications)
      .where(inArray(notifications.id, stale.slice(i, i + 500)))
      .run();
  return stale.length;
}

let staleScanCursor = 0;

/**
 * Bounded request-time cleanup: physically deletes a limited batch of expired
 * rows, then re-checks a limited, rotating batch for lost access. No scheduler
 * is needed; an idle database keeps invisible expired rows until the next
 * request. Read paths filter independently, so this only affects storage.
 */
export function cleanupNotifications(
  db: Db,
  now = new Date(),
  batch = CLEANUP_BATCH
) {
  const expired = db
    .select({ id: notifications.id })
    .from(notifications)
    .where(lte(notifications.createdAt, retentionCutoff(now)))
    .orderBy(asc(notifications.createdAt))
    .limit(batch)
    .all()
    .map((row) => row.id);
  if (expired.length)
    db.delete(notifications).where(inArray(notifications.id, expired)).run();

  const rows = db
    .select()
    .from(notifications)
    .where(gt(notifications.id, staleScanCursor))
    .orderBy(asc(notifications.id))
    .limit(batch)
    .all();
  staleScanCursor = rows.length < batch ? 0 : rows[rows.length - 1].id;
  const stale = rows
    .filter((row) => !hasPersistentAccess(db, row))
    .map((row) => row.id);
  if (stale.length)
    db.delete(notifications).where(inArray(notifications.id, stale)).run();
  return expired.length + stale.length;
}
