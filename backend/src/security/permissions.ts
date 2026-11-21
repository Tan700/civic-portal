import { Role } from '@prisma/client';

/**
 * Check if user possesses at least one of the specified roles.
 */
export function hasAnyRole(userRoles: Role[], requiredRoles: Role[]): boolean {
  return requiredRoles.some((r) => userRoles.includes(r));
}

/**
 * Separation of Duties check:
 * The officer who resolved a complaint can NEVER approve it.
 */
export function assertCanApproveComplaint(
  resolverId: string | null | undefined,
  currentUserId: string
): void {
  if (resolverId && resolverId === currentUserId) {
    throw new Error('SEPARATION_OF_DUTIES: The user who resolved this complaint cannot approve their own resolution.');
  }
}
