"use client";

import * as React from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchBranding, type BrandingData } from "@/api/client";

const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;

const FALLBACK_BRANDING: BrandingData = {
  corporationNameEn: "Municipal Civic Corporation",
  corporationNameMr: "महानगरपालिका नागरी सेवा",
  portalTitleEn: "Civic Operations Portal",
  portalTitleMr: "नागरी तक्रार निवारण पोर्टल",
  logoUrl: "/branding/logo-placeholder.svg"
};

export function useBranding() {
  const query = useQuery({
    queryKey: ["branding"],
    queryFn: fetchBranding,
    staleTime: 5 * 60 * 1000,
    retry: 1
  });

  const branding = query.data ?? FALLBACK_BRANDING;

  React.useEffect(() => {
    if (typeof document === "undefined") return;
    if (branding.primaryColor && HEX_COLOR_RE.test(branding.primaryColor)) {
      document.documentElement.style.setProperty("--primary", branding.primaryColor);
    }
  }, [branding.primaryColor]);

  return {
    ...query,
    branding
  };
}
