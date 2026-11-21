"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.hasAnyRole = hasAnyRole;
exports.assertCanApproveComplaint = assertCanApproveComplaint;
/**
 * Check if user possesses at least one of the specified roles.
 */
function hasAnyRole(userRoles, requiredRoles) {
    return requiredRoles.some((r) => userRoles.includes(r));
}
/**
 * Separation of Duties check:
 * The officer who resolved a complaint can NEVER approve it.
 */
function assertCanApproveComplaint(resolverId, currentUserId) {
    if (resolverId && resolverId === currentUserId) {
        throw new Error('SEPARATION_OF_DUTIES: The user who resolved this complaint cannot approve their own resolution.');
    }
}
