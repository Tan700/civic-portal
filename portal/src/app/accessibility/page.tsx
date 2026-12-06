"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowLeft, Info } from "lucide-react";
import { useBranding } from "@/hooks/use-branding";
import { UtilityStrip } from "@/components/layout/utility-strip";
import { HeaderBand } from "@/components/layout/header-band";
import { Footer } from "@/components/layout/footer";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export default function AccessibilityPage() {
  const t = useTranslations();
  const { branding } = useBranding();

  return (
    <div className="flex min-h-screen flex-col bg-bg text-text overflow-x-clip">
      <UtilityStrip skipHref="#main-content" />
      <HeaderBand branding={branding} />

      <main
        id="main-content"
        tabIndex={-1}
        className="mx-auto w-full max-w-4xl flex-1 px-4 py-8 sm:px-6 space-y-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="text-2xl font-semibold text-text">{t("accessibility.pageTitle")}</h1>
          <Button asChild variant="secondary" size="sm">
            <Link href="/overview">
              <ArrowLeft className="h-4 w-4" strokeWidth={1.5} aria-hidden="true" />
              <span>{t("states.goToOverview")}</span>
            </Link>
          </Button>
        </div>

        <div className="flex items-start gap-3 rounded-[var(--radius-card)] border border-info/30 bg-info-subtle p-4 text-sm text-text">
          <Info className="mt-0.5 h-4 w-4 shrink-0 text-info" strokeWidth={1.5} aria-hidden="true" />
          <div className="space-y-1">
            <Badge tone="info">{t("common.tbd")}</Badge>
            <p>{t("accessibility.statusNotice")}</p>
          </div>
        </div>

        <Card>
          <CardHeader>
            <CardTitle>{t("accessibility.commitmentTitle")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4 text-sm leading-relaxed text-text">
            <p>{t("accessibility.commitmentBody")}</p>
            <h2 className="text-base font-semibold text-text">
              {t("accessibility.featuresTitle")}
            </h2>
            <ul className="list-disc space-y-1.5 pl-5 text-text-muted">
              <li>{t("accessibility.featureSkip")}</li>
              <li>{t("accessibility.featureResize")}</li>
              <li>{t("accessibility.featureLanguage")}</li>
              <li>{t("accessibility.featureKeyboard")}</li>
            </ul>
            <h2 className="text-base font-semibold text-text">
              {t("accessibility.feedbackTitle")}
            </h2>
            <p className="text-text-muted">{t("accessibility.feedbackBody")}</p>
          </CardContent>
        </Card>
      </main>

      <Footer branding={branding} />
    </div>
  );
}
