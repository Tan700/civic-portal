"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { setClientLocaleCookie, updateMyLanguagePreference } from "@/api/client";
import type { Locale } from "@/i18n/config";
import { useTextScale } from "@/hooks/use-text-scale";
import { cn } from "@/lib/utils";
import { useToast } from "@/components/ui/toast";

interface UtilityStripProps {
  isAuthenticated?: boolean;
  skipHref?: string;
}

export function UtilityStrip({
  isAuthenticated = false,
  skipHref = "#main-content"
}: UtilityStripProps) {
  const t = useTranslations("common");
  const tErrors = useTranslations("errors");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { pushToast } = useToast();
  const { scalePercent, canDecrease, canIncrease, decrease, reset, increase } = useTextScale();
  const [switchingLocale, setSwitchingLocale] = React.useState(false);

  const handleLanguageChange = async (nextLocale: Locale) => {
    if (nextLocale === locale || switchingLocale) return;
    setSwitchingLocale(true);
    setClientLocaleCookie(nextLocale);

    if (isAuthenticated) {
      try {
        await updateMyLanguagePreference(nextLocale);
      } catch {
        pushToast({
          tone: "warning",
          title: tErrors("UNKNOWN")
        });
      }
    }

    router.refresh();
    setSwitchingLocale(false);
  };

  return (
    <div className="border-b border-border bg-surface text-xs text-text-muted">
      <div className="mx-auto flex max-w-[var(--content-max-width)] flex-wrap items-center justify-between gap-2 px-4 py-1.5 sm:px-6">
        <a
          href={skipHref}
          className="rounded-[var(--radius-control)] px-2 py-1 font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-primary"
        >
          {t("skipToMain")}
        </a>

        <div className="flex flex-wrap items-center gap-3">
          <div
            role="group"
            aria-label={t("textSizeGroup")}
            className="inline-flex items-center rounded-[var(--radius-control)] border border-border bg-bg p-0.5"
          >
            <button
              type="button"
              onClick={decrease}
              disabled={!canDecrease}
              aria-label={`A- ${t("textSizeDecrease")}`}
              className="rounded-[var(--radius-control)] px-2 py-0.5 font-medium text-text hover:bg-surface disabled:opacity-40 cursor-pointer"
            >
              A-
            </button>
            <button
              type="button"
              onClick={reset}
              aria-label={`A ${t("textSizeReset")}`}
              className={cn(
                "rounded-[var(--radius-control)] px-2 py-0.5 font-medium cursor-pointer",
                scalePercent === 100
                  ? "bg-surface text-primary"
                  : "text-text hover:bg-surface"
              )}
            >
              A
            </button>
            <button
              type="button"
              onClick={increase}
              disabled={!canIncrease}
              aria-label={`A+ ${t("textSizeIncrease")}`}
              className="rounded-[var(--radius-control)] px-2 py-0.5 font-medium text-text hover:bg-surface disabled:opacity-40 cursor-pointer"
            >
              A+
            </button>
          </div>

          <div
            role="group"
            aria-label={t("languageSwitchLabel")}
            className="inline-flex items-center rounded-[var(--radius-control)] border border-border bg-bg p-0.5"
          >
            <button
              type="button"
              onClick={() => handleLanguageChange("en")}
              disabled={switchingLocale}
              aria-pressed={locale === "en"}
              data-testid="lang-switch-en"
              className={cn(
                "rounded-[var(--radius-control)] px-2.5 py-0.5 font-medium transition-colors cursor-pointer",
                locale === "en"
                  ? "bg-primary text-text-on-primary"
                  : "text-text hover:bg-surface"
              )}
            >
              {t("englishLabel")}
            </button>
            <span aria-hidden="true" className="px-1 text-border">
              |
            </span>
            <button
              type="button"
              onClick={() => handleLanguageChange("mr")}
              disabled={switchingLocale}
              aria-pressed={locale === "mr"}
              data-testid="lang-switch-mr"
              className={cn(
                "rounded-[var(--radius-control)] px-2.5 py-0.5 font-medium transition-colors cursor-pointer",
                locale === "mr"
                  ? "bg-primary text-text-on-primary"
                  : "text-text hover:bg-surface"
              )}
            >
              {t("marathiLabel")}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
