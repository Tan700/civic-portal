"use client";

import * as React from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import { ArrowRight, ShieldCheck } from "lucide-react";
import { fetchClientConfig } from "@/api/client";
import { useMe } from "@/hooks/use-me";
import { extractUserRoles, getVisibleNavGroups } from "@/lib/navigation";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";

export default function OverviewPage() {
  const t = useTranslations();
  const meQuery = useMe(true);
  const configQuery = useQuery({
    queryKey: ["clientConfig"],
    queryFn: fetchClientConfig,
    staleTime: 60 * 1000
  });

  if (meQuery.isLoading || configQuery.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <div className="grid gap-6 md:grid-cols-2">
          <Skeleton className="h-56 w-full" />
          <Skeleton className="h-56 w-full" />
        </div>
      </div>
    );
  }

  if (meQuery.isError) {
    return <ErrorState error={meQuery.error} onRetry={() => void meQuery.refetch()} />;
  }

  const user = meQuery.data;
  const userRoles = extractUserRoles(user?.assignments);
  const visibleGroups = getVisibleNavGroups(userRoles);
  const config = configQuery.data;

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-2xl font-semibold text-text">
          {t("overview.welcomeHeading", { name: user?.name ?? "" })}
        </h1>
        <p className="text-sm text-text-muted">{t("overview.sessionActiveNote")}</p>
      </div>

      <div className="grid gap-6 lg:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle>{t("overview.profileCardTitle")}</CardTitle>
            <CardDescription>{user?.tenantId}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <dl className="grid gap-3 sm:grid-cols-2 text-sm">
              <div>
                <dt className="text-xs font-medium text-text-muted">{t("overview.phoneLabel")}</dt>
                <dd className="mt-0.5 font-medium text-text tabular-nums">
                  {user?.phoneMasked ?? "—"}
                </dd>
              </div>
              <div>
                <dt className="text-xs font-medium text-text-muted">{t("overview.languageLabel")}</dt>
                <dd className="mt-0.5 font-medium text-text uppercase">{user?.language ?? "en"}</dd>
              </div>
            </dl>

            <div className="space-y-2 border-t border-border pt-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-text-muted">
                {t("overview.assignmentsTitle")}
              </h3>
              {!user?.assignments || user.assignments.length === 0 ? (
                <EmptyState
                  title={t("overview.emptyStateTitle")}
                  actionLabel={t("overview.emptyStateAction")}
                  onAction={() => void meQuery.refetch()}
                />
              ) : (
                <ul className="space-y-2">
                  {user.assignments.map((assignment) => (
                    <li
                      key={assignment.id}
                      className="flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-bg px-3 py-2 text-sm"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-text break-words">
                          {assignment.orgNodeName} ({assignment.orgNodeType})
                        </p>
                        <p className="text-xs text-text-muted break-words">
                          {t("overview.departmentLabel")}:{" "}
                          {assignment.departmentName || t("overview.noDepartment")}
                        </p>
                      </div>
                      <Badge
                        tone="primary"
                        icon={<ShieldCheck className="h-3.5 w-3.5" strokeWidth={1.5} />}
                      >
                        {t(`roles.${assignment.role}`)}
                      </Badge>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t("overview.configCardTitle")}</CardTitle>
          </CardHeader>
          <CardContent>
            {configQuery.isError ? (
              <ErrorState error={configQuery.error} onRetry={() => void configQuery.refetch()} />
            ) : (
              <dl className="grid gap-4 sm:grid-cols-2 text-sm">
                <div className="rounded-[var(--radius-control)] border border-border bg-bg p-3">
                  <dt className="text-xs text-text-muted">{t("overview.geofenceRadius")}</dt>
                  <dd className="mt-1 text-base font-semibold text-text tabular-nums">
                    {t("overview.metersUnit", { value: config?.geofenceRadiusMeters ?? 100 })}
                  </dd>
                </div>
                <div className="rounded-[var(--radius-control)] border border-border bg-bg p-3">
                  <dt className="text-xs text-text-muted">{t("overview.minTimeOnSite")}</dt>
                  <dd className="mt-1 text-base font-semibold text-text tabular-nums">
                    {t("overview.secondsUnit", { value: config?.minTimeOnSiteSeconds ?? 120 })}
                  </dd>
                </div>
                <div className="rounded-[var(--radius-control)] border border-border bg-bg p-3">
                  <dt className="text-xs text-text-muted">{t("overview.maxForwardCount")}</dt>
                  <dd className="mt-1 text-base font-semibold text-text tabular-nums">
                    {t("overview.countUnit", { value: config?.maxForwardCount ?? 3 })}
                  </dd>
                </div>
                <div className="rounded-[var(--radius-control)] border border-border bg-bg p-3">
                  <dt className="text-xs text-text-muted">{t("overview.maxHoldDays")}</dt>
                  <dd className="mt-1 text-base font-semibold text-text tabular-nums">
                    {t("overview.daysUnit", { value: config?.maxHoldDurationDays ?? 14 })}
                  </dd>
                </div>
                <div className="rounded-[var(--radius-control)] border border-border bg-bg p-3 sm:col-span-2">
                  <dt className="text-xs text-text-muted">{t("overview.sessionTimeout")}</dt>
                  <dd className="mt-1 text-base font-semibold text-text tabular-nums">
                    {t("overview.secondsUnit", { value: config?.sessionTimeoutSeconds ?? 900 })}
                  </dd>
                </div>
              </dl>
            )}
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>{t("overview.quickLinksTitle")}</CardTitle>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {visibleGroups.flatMap((group) =>
              group.items
                .filter((item) => item.href !== "/overview")
                .map((item) => (
                  <Link
                    key={item.id}
                    href={item.href}
                    className="flex items-center justify-between gap-2 rounded-[var(--radius-control)] border border-border bg-bg px-4 py-3 text-sm font-medium text-text hover:bg-primary-subtle hover:text-primary transition-colors"
                  >
                    <span className="min-w-0 break-words">{t(item.labelKey)}</span>
                    <ArrowRight className="h-4 w-4 shrink-0" strokeWidth={1.5} aria-hidden="true" />
                  </Link>
                ))
            )}
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
