import { Role } from '@prisma/client';
export interface UserScope {
    tenantId: string;
    userId: string;
    roles: Role[];
    allowedWardNodeIds: string[];
    departmentId?: string | null;
    canSeeAllWardComplaints: boolean;
    isCityWide: boolean;
}
/**
 * The Central Scope Layer for complaint visibility.
 * All complaint read and list queries MUST go through this filter!
 */
export declare function buildComplaintScopeWhere(scope: UserScope): any;
/**
 * Asserts whether a given complaint is within the caller's allowed scope.
 * Throws an error with code FORBIDDEN if unauthorized.
 */
export declare function assertComplaintInScope(complaint: {
    tenantId: string;
    wardNodeId: string;
    departmentId?: string;
    currentOwnerId?: string | null;
    currentStatus?: string;
}, scope: UserScope): void;
