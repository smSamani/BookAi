export const STAFF_ROLE_IDS = Object.freeze([
  "admin",
  "technician",
  "support",
  "ai_operations_viewer",
  "ai_operations_operator",
]);

export const STAFF_PERMISSION_IDS = Object.freeze([
  "staff.session.self.read",
  "booking.staff.list",
  "booking.staff.read",
  "booking.assign",
  "booking.status.update",
  "repair_chat.staff.read",
  "repair_chat.staff.reply",
  "settings.read",
  "settings.update",
  "staff_user.list",
  "staff_user.read",
  "staff_user.create",
  "staff_user.update",
  "staff_user.disable",
  "staff_user.roles.manage",
  "staff_session.revoke",
  "ai_operations.read",
  "ai_operations.operate",
  "service_identity.list",
  "service_identity.read",
  "service_identity.create",
  "service_identity.update",
  "service_identity.disable",
  "service_identity.scopes.manage",
  "service_credential.create",
  "service_credential.rotate",
  "service_credential.revoke",
  "knowledge.read_internal",
  "knowledge.create",
  "knowledge.edit_draft",
  "knowledge.submit_review",
  "knowledge.review",
  "knowledge.approve",
  "knowledge.publish",
  "knowledge.archive",
  "knowledge.read_history",
]);

const ALL_STAFF_PERMISSIONS = Object.freeze([...STAFF_PERMISSION_IDS]);

export const ROLE_PERMISSIONS = Object.freeze({
  admin: ALL_STAFF_PERMISSIONS,
  technician: Object.freeze([
    "staff.session.self.read",
    "booking.staff.list",
    "booking.staff.read",
    "booking.status.update",
    "repair_chat.staff.read",
    "repair_chat.staff.reply",
    "knowledge.read_internal",
  ]),
  support: Object.freeze([
    "staff.session.self.read",
    "booking.staff.list",
    "booking.staff.read",
    "repair_chat.staff.read",
    "repair_chat.staff.reply",
    "knowledge.read_internal",
  ]),
  ai_operations_viewer: Object.freeze([
    "staff.session.self.read",
    "ai_operations.read",
    "knowledge.read_internal",
    "knowledge.read_history",
  ]),
  ai_operations_operator: Object.freeze([
    "staff.session.self.read",
    "ai_operations.read",
    "ai_operations.operate",
    "knowledge.read_internal",
    "knowledge.read_history",
  ]),
});

export function permissionsForRoles(roleIds = []) {
  const permissions = new Set();
  for (const roleId of roleIds) {
    for (const permission of ROLE_PERMISSIONS[roleId] || []) permissions.add(permission);
  }
  return [...permissions].sort();
}

export function hasStaffPermission(principal, permission) {
  return Boolean(principal?.permissions?.includes(permission));
}

export function hasAnyStaffPermission(principal, permissions = []) {
  return permissions.some((permission) => hasStaffPermission(principal, permission));
}
