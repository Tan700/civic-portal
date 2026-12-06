import type { components } from "@/api/generated/schema";

export type UserRole = components["schemas"]["UserRole"];

export interface NavItemConfig {
  id: string;
  labelKey: string;
  href: string;
  icon:
    | "layout-dashboard"
    | "inbox"
    | "check-square"
    | "list-checks"
    | "clock-alert"
    | "map"
    | "bar-chart-3"
    | "flag"
    | "clipboard-check"
    | "file-spreadsheet"
    | "building-2"
    | "users"
    | "smartphone"
    | "folder-tree"
    | "git-branch"
    | "message-square-text"
    | "sliders-horizontal"
    | "scroll-text";
  allowedRoles: readonly UserRole[];
  implementedInStage: number;
}

export interface NavGroupConfig {
  id: string;
  labelKey: string;
  items: readonly NavItemConfig[];
}

const ALL_PORTAL_ROLES: readonly UserRole[] = [
  "SUPER_ADMIN",
  "COMMISSIONER",
  "ZONE_OFFICER",
  "DEPARTMENT_HEAD",
  "WARD_OFFICER",
  "AUDITOR"
];

const OPERATIONAL_ROLES: readonly UserRole[] = [
  "SUPER_ADMIN",
  "COMMISSIONER",
  "ZONE_OFFICER",
  "DEPARTMENT_HEAD",
  "WARD_OFFICER"
];

const LEADERSHIP_AND_ADMIN_ROLES: readonly UserRole[] = [
  "SUPER_ADMIN",
  "COMMISSIONER",
  "ZONE_OFFICER"
];

const INTEGRITY_ROLES: readonly UserRole[] = [
  "SUPER_ADMIN",
  "COMMISSIONER",
  "ZONE_OFFICER",
  "AUDITOR"
];

const ADMIN_ONLY: readonly UserRole[] = ["SUPER_ADMIN"];

export const PORTAL_NAV_GROUPS: readonly NavGroupConfig[] = [
  {
    id: "overview",
    labelKey: "nav.groups.overview",
    items: [
      {
        id: "overview",
        labelKey: "nav.items.overview",
        href: "/overview",
        icon: "layout-dashboard",
        allowedRoles: ALL_PORTAL_ROLES,
        implementedInStage: 0
      }
    ]
  },
  {
    id: "complaints",
    labelKey: "nav.groups.complaints",
    items: [
      {
        id: "inbox",
        labelKey: "nav.items.inbox",
        href: "/complaints",
        icon: "inbox",
        allowedRoles: ALL_PORTAL_ROLES,
        implementedInStage: 1
      },
      {
        id: "reviewQueue",
        labelKey: "nav.items.reviewQueue",
        href: "/complaints/review",
        icon: "check-square",
        allowedRoles: ["SUPER_ADMIN", "COMMISSIONER", "ZONE_OFFICER", "WARD_OFFICER"],
        implementedInStage: 2
      },
      {
        id: "allComplaints",
        labelKey: "nav.items.allComplaints",
        href: "/complaints/all",
        icon: "list-checks",
        allowedRoles: ALL_PORTAL_ROLES,
        implementedInStage: 1
      }
    ]
  },
  {
    id: "monitoring",
    labelKey: "nav.groups.monitoring",
    items: [
      {
        id: "slaMonitor",
        labelKey: "nav.items.slaMonitor",
        href: "/monitoring/sla",
        icon: "clock-alert",
        allowedRoles: ALL_PORTAL_ROLES,
        implementedInStage: 3
      },
      {
        id: "map",
        labelKey: "nav.items.map",
        href: "/monitoring/map",
        icon: "map",
        allowedRoles: ALL_PORTAL_ROLES,
        implementedInStage: 3
      },
      {
        id: "performance",
        labelKey: "nav.items.performance",
        href: "/monitoring/performance",
        icon: "bar-chart-3",
        allowedRoles: [...LEADERSHIP_AND_ADMIN_ROLES, "DEPARTMENT_HEAD", "WARD_OFFICER", "AUDITOR"],
        implementedInStage: 4
      }
    ]
  },
  {
    id: "integrity",
    labelKey: "nav.groups.integrity",
    items: [
      {
        id: "flags",
        labelKey: "nav.items.flags",
        href: "/integrity/flags",
        icon: "flag",
        allowedRoles: INTEGRITY_ROLES,
        implementedInStage: 4
      },
      {
        id: "audits",
        labelKey: "nav.items.audits",
        href: "/integrity/audits",
        icon: "clipboard-check",
        allowedRoles: INTEGRITY_ROLES,
        implementedInStage: 4
      }
    ]
  },
  {
    id: "reports",
    labelKey: "nav.groups.reports",
    items: [
      {
        id: "reports",
        labelKey: "nav.items.reports",
        href: "/reports",
        icon: "file-spreadsheet",
        allowedRoles: [...OPERATIONAL_ROLES, "AUDITOR"],
        implementedInStage: 5
      }
    ]
  },
  {
    id: "administration",
    labelKey: "nav.groups.administration",
    items: [
      {
        id: "organisation",
        labelKey: "nav.items.organisation",
        href: "/admin/organisation",
        icon: "building-2",
        allowedRoles: ["SUPER_ADMIN", "COMMISSIONER"],
        implementedInStage: 5
      },
      {
        id: "users",
        labelKey: "nav.items.users",
        href: "/admin/users",
        icon: "users",
        allowedRoles: ["SUPER_ADMIN", "COMMISSIONER", "WARD_OFFICER"],
        implementedInStage: 5
      },
      {
        id: "devices",
        labelKey: "nav.items.devices",
        href: "/admin/devices",
        icon: "smartphone",
        allowedRoles: ["SUPER_ADMIN", "COMMISSIONER", "WARD_OFFICER"],
        implementedInStage: 5
      },
      {
        id: "catalogue",
        labelKey: "nav.items.catalogue",
        href: "/admin/catalogue",
        icon: "folder-tree",
        allowedRoles: ADMIN_ONLY,
        implementedInStage: 5
      },
      {
        id: "slaEscalation",
        labelKey: "nav.items.slaEscalation",
        href: "/admin/sla-escalation",
        icon: "git-branch",
        allowedRoles: ADMIN_ONLY,
        implementedInStage: 5
      },
      {
        id: "templates",
        labelKey: "nav.items.templates",
        href: "/admin/templates",
        icon: "message-square-text",
        allowedRoles: ADMIN_ONLY,
        implementedInStage: 5
      },
      {
        id: "settings",
        labelKey: "nav.items.settings",
        href: "/admin/settings",
        icon: "sliders-horizontal",
        allowedRoles: ["SUPER_ADMIN", "COMMISSIONER"],
        implementedInStage: 5
      }
    ]
  },
  {
    id: "auditLog",
    labelKey: "nav.groups.auditLog",
    items: [
      {
        id: "auditLog",
        labelKey: "nav.items.auditLog",
        href: "/audit-log",
        icon: "scroll-text",
        allowedRoles: INTEGRITY_ROLES,
        implementedInStage: 4
      }
    ]
  }
];

export function extractUserRoles(
  assignments: ReadonlyArray<{ role: UserRole }> | undefined | null
): UserRole[] {
  if (!assignments || assignments.length === 0) return [];
  return Array.from(new Set(assignments.map((item) => item.role)));
}

export function isItemAllowedForRoles(
  allowedRoles: readonly UserRole[],
  userRoles: readonly UserRole[]
): boolean {
  if (userRoles.length === 0) return false;
  if (userRoles.includes("SUPER_ADMIN")) return true;
  return userRoles.some((role) => allowedRoles.includes(role));
}

export function getVisibleNavGroups(userRoles: readonly UserRole[]): NavGroupConfig[] {
  return PORTAL_NAV_GROUPS.map((group) => ({
    ...group,
    items: group.items.filter((item) => isItemAllowedForRoles(item.allowedRoles, userRoles))
  })).filter((group) => group.items.length > 0);
}

export function findNavItemByPath(pathname: string): NavItemConfig | undefined {
  for (const group of PORTAL_NAV_GROUPS) {
    for (const item of group.items) {
      if (item.href === pathname) return item;
    }
  }
  return undefined;
}
