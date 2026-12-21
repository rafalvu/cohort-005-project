/** A student on the roster who no longer has an Enrollment. */
// @ts-nocheck

export function isLapsed(student: { enrollmentId: number | null }): boolean {
  return student.enrollmentId === null;
}
