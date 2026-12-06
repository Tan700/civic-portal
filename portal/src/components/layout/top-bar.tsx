"use client";

import * as React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import {
  Bell,
  CheckCheck,
  ChevronDown,
  LogOut,
  Menu,
  Search,
  User as UserIcon
} from "lucide-react";
import {
  fetchNotifications,
  logoutSession,
  markAllNotificationsRead,
  markNotificationRead,
  type UserProfile
} from "@/api/client";
import { findNavItemByPath } from "@/lib/navigation";
import { formatDateTimeDDMMYYYY } from "@/i18n/formatters";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog";
import { Badge } from "@/components/ui/badge";

interface TopBarProps {
  user?: UserProfile;
  onOpenMobileMenu: () => void;
}

export function TopBar({ user, onOpenMobileMenu }: TopBarProps) {
  const pathname = usePathname();
  const router = useRouter();
  const t = useTranslations();
  const queryClient = useQueryClient();
  const [searchOpen, setSearchOpen] = React.useState(false);

  const navItem = findNavItemByPath(pathname);
  const currentTitle = navItem
    ? t(navItem.labelKey)
    : pathname === "/accessibility"
      ? t("accessibility.pageTitle")
      : t("overview.pageTitle");

  React.useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setSearchOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const notificationsQuery = useQuery({
    queryKey: ["notifications"],
    queryFn: () => fetchNotifications({ page: 1, limit: 10 }),
    enabled: Boolean(user),
    staleTime: 30 * 1000
  });

  const markReadMutation = useMutation({
    mutationFn: (id: string) => markNotificationRead(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    }
  });

  const markAllMutation = useMutation({
    mutationFn: () => markAllNotificationsRead(),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["notifications"] });
    }
  });

  const logoutMutation = useMutation({
    mutationFn: logoutSession,
    onSuccess: () => {
      queryClient.clear();
      router.push("/login");
      router.refresh();
    }
  });

  const primaryAssignment = user?.assignments?.[0];
  const roleLabel = primaryAssignment ? t(`roles.${primaryAssignment.role}`) : t("common.notAvailable");
  const areaLabel = primaryAssignment
    ? `${primaryAssignment.orgNodeName} (${primaryAssignment.orgNodeType})`
    : t("common.notAvailable");

  const unreadCount = notificationsQuery.data?.unreadCount ?? 0;
  const notificationItems = notificationsQuery.data?.items ?? [];

  return (
    <div className="sticky top-0 z-30 border-b border-border bg-surface">
      <div className="mx-auto flex min-h-[var(--topbar-height)] max-w-[var(--content-max-width)] flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
        <div className="flex min-w-0 items-center gap-2">
          <Button
            variant="ghost"
            size="icon"
            onClick={onOpenMobileMenu}
            aria-label={t("nav.openMenu")}
            className="lg:hidden"
          >
            <Menu className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
          </Button>

          <nav aria-label="Breadcrumb" className="flex min-w-0 items-center gap-1.5 text-sm">
            <Link href="/overview" className="text-text-muted hover:text-text">
              {t("topBar.breadcrumbRoot")}
            </Link>
            <span aria-hidden="true" className="text-text-muted">
              /
            </span>
            <span className="font-semibold text-text break-words">{currentTitle}</span>
          </nav>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            className="inline-flex min-h-10 items-center gap-2 rounded-[var(--radius-control)] border border-border bg-bg px-3 text-sm text-text-muted hover:bg-surface-muted hover:text-text cursor-pointer"
          >
            <Search className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
            <span className="hidden sm:inline">{t("topBar.searchTrigger")}</span>
            <kbd className="hidden rounded border border-border bg-surface px-1.5 py-0.5 text-xs font-medium text-text-muted md:inline">
              {t("topBar.searchShortcut")}
            </kbd>
          </button>

          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="secondary"
                size="icon"
                aria-label={
                  unreadCount > 0
                    ? `${t("topBar.notificationsLabel")} ${unreadCount}`
                    : t("topBar.notificationsLabel")
                }
                className="relative"
              >
                <Bell className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                {unreadCount > 0 ? (
                  <span className="absolute -top-1 -right-1 inline-flex min-w-5 items-center justify-center rounded-[var(--radius-pill)] bg-primary px-1 text-xs font-semibold text-text-on-primary tabular-nums">
                    {unreadCount}
                  </span>
                ) : null}
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-80 p-0">
              <div className="flex items-center justify-between border-b border-border px-4 py-3">
                <span className="text-sm font-semibold text-text">
                  {t("topBar.notificationsLabel")}
                </span>
                {unreadCount > 0 ? (
                  <button
                    type="button"
                    onClick={() => markAllMutation.mutate()}
                    className="inline-flex items-center gap-1 text-xs font-medium text-primary hover:underline cursor-pointer"
                  >
                    <CheckCheck className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>{t("topBar.markAllRead")}</span>
                  </button>
                ) : null}
              </div>
              <div className="max-h-80 overflow-y-auto divide-y divide-border">
                {notificationItems.length === 0 ? (
                  <p className="px-4 py-6 text-center text-sm text-text-muted">
                    {t("topBar.notificationsEmpty")}
                  </p>
                ) : (
                  notificationItems.map((item) => (
                    <div key={item.id} className="flex flex-col gap-1 px-4 py-3 text-sm">
                      <div className="flex items-start justify-between gap-2">
                        <p className="font-medium text-text">{item.title}</p>
                        {!item.isRead && item.id ? (
                          <button
                            type="button"
                            onClick={() => markReadMutation.mutate(item.id!)}
                            className="shrink-0 text-xs font-medium text-primary hover:underline cursor-pointer"
                          >
                            {t("topBar.markRead")}
                          </button>
                        ) : null}
                      </div>
                      <p className="text-xs text-text-muted">{item.message}</p>
                      <p className="text-xs text-text-muted tabular-nums">
                        {formatDateTimeDDMMYYYY(item.createdAt)}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </PopoverContent>
          </Popover>

          <Popover>
            <PopoverTrigger asChild>
              <Button
                variant="secondary"
                data-testid="user-menu-trigger"
                className="max-w-xs justify-between gap-2 px-3"
              >
                <UserIcon className="h-4 w-4 shrink-0 text-primary" strokeWidth={1.5} aria-hidden="true" />
                <span className="sr-only">{t("topBar.userMenuLabel")}: </span>
                <span className="hidden truncate text-left sm:inline">
                  {user?.name || roleLabel}
                </span>
                <ChevronDown className="h-4 w-4 shrink-0 text-text-muted" strokeWidth={1.5} aria-hidden="true" />
              </Button>
            </PopoverTrigger>
            <PopoverContent className="w-72 p-4 space-y-3">
              <div className="space-y-1 border-b border-border pb-3">
                <p className="text-sm font-semibold text-text break-words">
                  {user?.name || t("common.loading")}
                </p>
                <p className="text-xs text-text-muted tabular-nums">{user?.phoneMasked}</p>
                <div className="pt-1">
                  <Badge tone="primary">{roleLabel}</Badge>
                </div>
              </div>
              <div className="space-y-1 text-xs">
                <p className="font-medium text-text-muted">{t("topBar.assignedArea")}</p>
                <p className="text-text break-words">{areaLabel}</p>
              </div>
              <Button
                variant="secondary"
                className="w-full justify-start"
                data-testid="logout-button"
                disabled={logoutMutation.isPending}
                onClick={() => logoutMutation.mutate()}
              >
                <LogOut className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
                <span>{t("topBar.signOut")}</span>
              </Button>
            </PopoverContent>
          </Popover>
        </div>
      </div>

      <Dialog open={searchOpen} onOpenChange={setSearchOpen}>
        <DialogContent closeLabel={t("common.close")}>
          <DialogHeader>
            <DialogTitle>{t("topBar.commandPaletteTitle")}</DialogTitle>
            <DialogDescription>{t("topBar.commandPaletteStageNote")}</DialogDescription>
          </DialogHeader>
        </DialogContent>
      </Dialog>
    </div>
  );
}
