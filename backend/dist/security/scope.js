"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.buildComplaintScopeWhere = buildComplaintScopeWhere;
exports.assertComplaintInScope = assertComplaintInScope;
const client_1 = require("@prisma/client");
/**
 * The Central Scope Layer for complaint visibility.
 * All complaint read and list queries MUST go through this filter!
 */
function buildComplaintScopeWhere(scope) {
    // Base tenant boundary
    const where = {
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
    }
    else {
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
    if (scope.roles.includes(client_1.Role.FIELD_OFFICER) && !scope.roles.includes(client_1.Role.WARD_OFFICER) && !scope.isCityWide) {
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
function assertComplaintInScope(complaint, scope) {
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
    if (scope.roles.includes(client_1.Role.FIELD_OFFICER) && !scope.roles.includes(client_1.Role.WARD_OFFICER)) {
        if (!scope.canSeeAllWardComplaints) {
            if (complaint.currentOwnerId !== scope.userId && complaint.currentStatus !== 'SUBMITTED') {
                throw new Error('FORBIDDEN_NOT_ASSIGNED: Field officer can only view assigned or unassigned submitted complaints');
            }
        }
    }
}
