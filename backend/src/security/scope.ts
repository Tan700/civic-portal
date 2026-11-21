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
export function buildComplaintScopeWhere(scope: UserScope) {
  // Base tenant boundary
  const where: any = {
    tenantId: scope.tenantId
  };

  // If city-wide access (SUPER_ADMIN or COMMISSIONER at root)
  if (scope.isCityWide) {
    if (scope.departmentId) {
      where.departmentId = scope.departmentId;
    }
    return where;
  }

  // If user has specific ward subtree nodes
  if (scope.allowedWardNodeIds.length > 0) {
    where.wardNodeId = { in: scope.allowedWardNodeIds };
  } else {
    // If no wards assigned, user sees nothing
    where.wardNodeId = { in: [] };
  }

  // If department head, filter by authorized department
  if (scope.departmentId) {
    where.departmentId = scope.departmentId;
  }

  // Field officer visibility rule:
  // If canSeeAllWardComplaints is false, field officers see only open complaints assigned to them
  // or newly submitted complaints pending triage.
  if (scope.roles.includes(Role.FIELD_OFFICER) && !scope.roles.includes(Role.WARD_OFFICER) && !scope.isCityWide) {
    if (!scope.canSeeAllWardComplaints) {
      where.OR = [
        { currentOwnerId: scope.userId },
        { currentStatus: 'SUBMITTED' }
      ];
    }
  }

  return where;
}

/**
 * Asserts whether a given complaint is within the caller's allowed scope.
 * Throws an error with code FORBIDDEN if unauthorized.
 */
export function assertComplaintInScope(complaint: { tenantId: string; wardNodeId: string; departmentId?: string; currentOwnerId?: string | null; currentStatus?: string }, scope: UserScope): void {
  if (complaint.tenantId !== scope.tenantId) {
    throw new Error('FORBIDDEN_CROSS_TENANT: Cross-tenant access is prohibited');
  }

  if (scope.isCityWide) {
    if (scope.departmentId && complaint.departmentId !== scope.departmentId) {
      throw new Error('FORBIDDEN_DEPARTMENT: Complaint outside assigned department');
    }
    return;
  }

  if (!scope.allowedWardNodeIds.includes(complaint.wardNodeId)) {
    throw new Error('FORBIDDEN_WARD: Complaint outside assigned ward boundary');
  }

  if (scope.departmentId && complaint.departmentId !== scope.departmentId) {
    throw new Error('FORBIDDEN_DEPARTMENT: Complaint outside assigned department');
  }

  if (scope.roles.includes(Role.FIELD_OFFICER) && !scope.roles.includes(Role.WARD_OFFICER)) {
    if (!scope.canSeeAllWardComplaints) {
      if (complaint.currentOwnerId !== scope.userId && complaint.currentStatus !== 'SUBMITTED') {
        throw new Error('FORBIDDEN_NOT_ASSIGNED: Field officer can only view assigned or unassigned submitted complaints');
      }
    }
  }
}
