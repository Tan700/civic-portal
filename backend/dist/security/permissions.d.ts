import { Role } from '@prisma/client';
/**
 * Check if user possesses at least one of the specified roles.
 */
export declare function hasAnyRole(userRoles: Role[], requiredRoles: Role[]): boolean;
/**
 * Separation of Duties check:
 * The officer who resolved a complaint can NEVER approve it.
 */
export declare function assertCanApproveComplaint(resolverId: string | null | undefined, currentUserId: string): void;
