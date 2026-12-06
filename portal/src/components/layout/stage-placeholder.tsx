"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ShieldAlert } from "lucide-react";
import { useMe } from "@/hooks/use-me";
import { extractUserRoles, findNavItemByPath, isItemAllowedForRoles } from "@/lib/navigation";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";

export function StagePlaceholder({ routePath }: { routePath: string }) {
  const t = useTranslations();
  const meQuery = useMe(true);
  const navItem = findNavItemByPath(routePath);
  const userRoles = extractUserRoles(meQuery.data?.assignments);

  if (meQuery.isLoading) {
    return <Skeleton className="h-48 w-full" />;
  }

  if (navItem && !isItemAllowedForRoles(navItem.allowedRoles, userRoles)) {
    return (
      <Card>
        <CardContent className="flex flex-col items-start gap-4 p-6">
          <div className="inline-flex items-center gap-2 text-danger">
            <ShieldAlert className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
            <span className="text-sm font-semibold tabular-nums">{t("states.forbiddenCode")}</span>
          </div>
          <h1 className="text-xl font-semibold text-text">{t("states.forbiddenTitle")}</h1>
          <p className="text-sm text-text-muted">{t("states.forbiddenDescription")}</p>
          <Button asChild variant="primary">
            <Link href="/overview">{t("states.goToOverview")}</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{navItem ? t(navItem.labelKey) : t("stagePlaceholder.title")}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <h1 className="text-lg font-semibold text-text">{t("stagePlaceholder.title")}</h1>
        <p className="text-sm text-text-muted">{t("stagePlaceholder.description")}</p>
        <Button asChild variant="secondary">
          <Link href="/overview">{t("stagePlaceholder.backToOverview")}</Link>
        </Button>
      </CardContent>
    </Card>
  );
}
