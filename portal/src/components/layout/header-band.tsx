"use client";

import * as React from "react";
import { useLocale } from "next-intl";
import type { BrandingData } from "@/api/client";

interface HeaderBandProps {
  branding: BrandingData;
}

export function HeaderBand({ branding }: HeaderBandProps) {
  const locale = useLocale();
  const [failedLogoUrl, setFailedLogoUrl] = React.useState<string | null>(null);

  const logoSrc =
    failedLogoUrl && failedLogoUrl === branding.logoUrl
      ? "/branding/logo-placeholder.svg"
      : branding.logoUrl || "/branding/logo-placeholder.svg";

  const corpEn = branding.corporationNameEn || "Municipal Civic Corporation";
  const corpMr = branding.corporationNameMr || "महानगरपालिका नागरी सेवा";
  const portalTitle =
    locale === "mr"
      ? branding.portalTitleMr || "नागरी तक्रार निवारण पोर्टल"
      : branding.portalTitleEn || "Civic Operations Portal";

  return (
    <header className="bg-primary text-text-on-primary border-b border-primary-hover">
      <div className="mx-auto flex max-w-[var(--content-max-width)] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex min-w-0 items-center gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[var(--radius-control)] bg-surface p-1 text-primary">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={logoSrc}
              alt={corpEn}
              width={32}
              height={32}
              onError={() => {
                if (branding.logoUrl && logoSrc !== "/branding/logo-placeholder.svg") {
                  setFailedLogoUrl(branding.logoUrl);
                }
              }}
              className="h-8 w-8 object-contain"
            />
          </div>
          <div className="min-w-0">
            <p className="text-sm font-semibold leading-tight text-text-on-primary break-words">
              {corpEn}
            </p>
            <p className="text-xs leading-tight text-text-on-primary/90 break-words">
              {corpMr}
            </p>
          </div>
        </div>

        <p className="text-xs font-medium tracking-wide text-text-on-primary/90 sm:text-sm">
          {portalTitle}
        </p>
      </div>
    </header>
  );
}
