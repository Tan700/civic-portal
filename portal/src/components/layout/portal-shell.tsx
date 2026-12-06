"use client";

import * as React from "react";
import { useTranslations } from "next-intl";
import { useBranding } from "@/hooks/use-branding";
import { useMe } from "@/hooks/use-me";
import { extractUserRoles } from "@/lib/navigation";
import { UtilityStrip } from "./utility-strip";
import { HeaderBand } from "./header-band";
import { SidebarNav } from "./sidebar";
import { TopBar } from "./top-bar";
import { Footer } from "./footer";
import { Drawer, DrawerContent, DrawerTitle } from "@/components/ui/drawer";
import { ErrorState } from "@/components/feedback/error-state";
import { Skeleton } from "@/components/ui/skeleton";

export function PortalShell({ children }: { children: React.ReactNode }) {
  const t = useTranslations("nav");
  const tCommon = useTranslations("common");
  const { branding } = useBranding();
  const meQuery = useMe(true);
  const [sidebarCollapsed, setSidebarCollapsed] = React.useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = React.useState(false);

  const userRoles = React.useMemo(
    () => extractUserRoles(meQuery.data?.assignments),
    [meQuery.data?.assignments]
  );

  const lastRefresh = meQuery.dataUpdatedAt ? new Date(meQuery.dataUpdatedAt) : null;

  return (
    <div className="flex min-h-screen flex-col bg-bg text-text overflow-x-clip">
      <UtilityStrip isAuthenticated />
      <HeaderBand branding={branding} />
      <TopBar user={meQuery.data} onOpenMobileMenu={() => setMobileMenuOpen(true)} />

      <div className="mx-auto flex w-full max-w-[var(--content-max-width)] flex-1">
        <div className="hidden lg:block shrink-0">
          {meQuery.isLoading ? (
            <div className="h-full w-[var(--sidebar-width)] border-r border-border bg-surface p-4 space-y-3">
              <Skeleton className="h-4 w-24" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
              <Skeleton className="h-10 w-full" />
            </div>
          ) : (
            <SidebarNav
              userRoles={userRoles}
              collapsed={sidebarCollapsed}
              onToggleCollapse={() => setSidebarCollapsed((prev) => !prev)}
            />
          )}
        </div>

        <Drawer open={mobileMenuOpen} onOpenChange={setMobileMenuOpen}>
          <DrawerContent side="left" closeLabel={tCommon("close")} className="p-0 max-w-xs">
            <DrawerTitle className="sr-only">{t("sidebarLabel")}</DrawerTitle>
            <div className="pt-12 h-full">
              <SidebarNav
                userRoles={userRoles}
                collapsed={false}
                isMobileDrawer
                onNavigate={() => setMobileMenuOpen(false)}
              />
            </div>
          </DrawerContent>
        </Drawer>

        <main id="main-content" tabIndex={-1} className="min-w-0 flex-1 px-4 py-6 sm:px-6">
          {meQuery.isError ? (
            <ErrorState error={meQuery.error} onRetry={() => void meQuery.refetch()} />
          ) : (
            children
          )}
        </main>
      </div>

      <Footer branding={branding} lastRefresh={lastRefresh} />
    </div>
  );
}
