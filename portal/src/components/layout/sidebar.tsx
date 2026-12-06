"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  BarChart3,
  Building2,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  ClockAlert,
  FileSpreadsheet,
  Flag,
  FolderTree,
  GitBranch,
  Inbox,
  LayoutDashboard,
  ListChecks,
  Map as MapIcon,
  MessageSquareText,
  ScrollText,
  SlidersHorizontal,
  Smartphone,
  Users
} from "lucide-react";
import { getVisibleNavGroups, type NavItemConfig, type UserRole } from "@/lib/navigation";
import { cn } from "@/lib/utils";

const ICON_MAP: Record<NavItemConfig["icon"], React.ComponentType<{ className?: string; strokeWidth?: number }>> = {
  "layout-dashboard": LayoutDashboard,
  inbox: Inbox,
  "check-square": CheckSquare,
  "list-checks": ListChecks,
  "clock-alert": ClockAlert,
  map: MapIcon,
  "bar-chart-3": BarChart3,
  flag: Flag,
  "clipboard-check": ClipboardCheck,
  "file-spreadsheet": FileSpreadsheet,
  "building-2": Building2,
  users: Users,
  smartphone: Smartphone,
  "folder-tree": FolderTree,
  "git-branch": GitBranch,
  "message-square-text": MessageSquareText,
  "sliders-horizontal": SlidersHorizontal,
  "scroll-text": ScrollText
};

interface SidebarProps {
  userRoles: readonly UserRole[];
  collapsed: boolean;
  onToggleCollapse?: () => void;
  onNavigate?: () => void;
  isMobileDrawer?: boolean;
}

export function SidebarNav({
  userRoles,
  collapsed,
  onToggleCollapse,
  onNavigate,
  isMobileDrawer = false
}: SidebarProps) {
  const pathname = usePathname();
  const t = useTranslations();
  const groups = React.useMemo(() => getVisibleNavGroups(userRoles), [userRoles]);

  return (
    <nav
      aria-label={t("nav.sidebarLabel")}
      className={cn(
        "flex h-full flex-col bg-surface border-r border-border transition-[width] duration-[var(--motion-duration)] ease-[var(--motion-easing)]",
        isMobileDrawer
          ? "w-full border-r-0"
          : collapsed
            ? "w-[var(--sidebar-collapsed-width)]"
            : "w-[var(--sidebar-width)]"
      )}
    >
      <div className="flex-1 overflow-y-auto px-2 py-4 space-y-5">
        {groups.map((group) => (
          <div key={group.id} className="space-y-1">
            {!collapsed || isMobileDrawer ? (
              <p className="px-3 text-xs font-semibold uppercase tracking-wider text-text-muted">
                {t(group.labelKey)}
              </p>
            ) : null}
            <ul className="space-y-0.5">
              {group.items.map((item) => {
                const Icon = ICON_MAP[item.icon];
                const active = pathname === item.href;
                const label = t(item.labelKey);

                return (
                  <li key={item.id}>
                    <Link
                      href={item.href}
                      onClick={onNavigate}
                      title={collapsed && !isMobileDrawer ? label : undefined}
                      aria-current={active ? "page" : undefined}
                      className={cn(
                        "flex min-h-10 items-center gap-3 rounded-[var(--radius-control)] px-3 py-2 text-sm font-medium transition-colors duration-[var(--motion-duration)]",
                        active
                          ? "bg-primary-subtle text-primary"
                          : "text-text hover:bg-surface-muted",
                        collapsed && !isMobileDrawer && "justify-center px-2"
                      )}
                    >
                      <Icon className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                      {!collapsed || isMobileDrawer ? (
                        <span className="min-w-0 break-words leading-snug">{label}</span>
                      ) : (
                        <span className="sr-only">{label}</span>
                      )}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>

      {!isMobileDrawer && onToggleCollapse ? (
        <div className="border-t border-border p-2">
          <button
            type="button"
            onClick={onToggleCollapse}
            aria-label={collapsed ? t("nav.expandSidebar") : t("nav.collapseSidebar")}
            className="flex min-h-10 w-full items-center justify-center gap-2 rounded-[var(--radius-control)] px-2 text-xs font-medium text-text-muted hover:bg-surface-muted hover:text-text cursor-pointer"
          >
            {collapsed ? (
              <ChevronRight className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
            ) : (
              <>
                <ChevronLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                <span>{t("nav.collapseSidebar")}</span>
              </>
            )}
          </button>
        </div>
      ) : null}
    </nav>
  );
}
