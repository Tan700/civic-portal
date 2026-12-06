"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

export default function ForbiddenPage() {
  const t = useTranslations("states");

  return (
    <main
      id="main-content"
      className="flex min-h-screen items-center justify-center bg-bg p-6 text-text"
    >
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-start gap-4 p-6">
          <div className="inline-flex items-center gap-2 text-danger">
            <ShieldAlert className="h-5 w-5" strokeWidth={1.5} aria-hidden="true" />
            <span className="text-sm font-semibold tabular-nums">{t("forbiddenCode")}</span>
          </div>
          <h1 className="text-xl font-semibold text-text">{t("forbiddenTitle")}</h1>
          <p className="text-sm text-text-muted">{t("forbiddenDescription")}</p>
          <Button asChild variant="primary">
            <Link href="/overview">{t("goToOverview")}</Link>
          </Button>
        </CardContent>
      </Card>
    </main>
  );
}
