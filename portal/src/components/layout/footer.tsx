"use client";

import * as React from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import type { BrandingData } from "@/api/client";
import { formatDateTimeDDMMYYYY } from "@/i18n/formatters";

interface FooterProps {
  branding: BrandingData;
  lastRefresh?: Date | null;
}

export function Footer({ branding, lastRefresh }: FooterProps) {
  const t = useTranslations("common");
  const helpline = branding.citizenHelpline || t("helplineFallback");

  return (
    <footer className="border-t border-border bg-surface text-xs text-text-muted">
      <div className="mx-auto flex max-w-[var(--content-max-width)] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
          <span className="font-medium text-text tabular-nums">{t("appVersion")}</span>
          <span className="tabular-nums">
            {t("lastRefresh")}: {lastRefresh ? formatDateTimeDDMMYYYY(lastRefresh) : "—"}
          </span>
          <span>
            {t("helplineLabel")}: <span className="tabular-nums text-text">{helpline}</span>
          </span>
        </div>

        <Link
          href="/accessibility"
          className="font-medium text-primary underline-offset-4 hover:underline"
        >
          {t("accessibilityStatement")}
        </Link>
      </div>
    </footer>
  );
}
