"use client";

import * as React from "react";
import { WifiOff } from "lucide-react";
import { useTranslations } from "next-intl";

function subscribeConnectivity(callback: () => void) {
  window.addEventListener("offline", callback);
  window.addEventListener("online", callback);
  return () => {
    window.removeEventListener("offline", callback);
    window.removeEventListener("online", callback);
  };
}

export function OfflineBanner() {
  const t = useTranslations("common");
  const isOffline = React.useSyncExternalStore(
    subscribeConnectivity,
    () => !navigator.onLine,
    () => false
  );

  if (!isOffline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="flex items-center justify-center gap-2 border-b border-warning/30 bg-warning-subtle px-4 py-2 text-xs font-medium text-warning-text"
    >
      <WifiOff className="h-4 w-4 shrink-0 text-warning" strokeWidth={1.5} aria-hidden="true" />
      <span>{t("offlineBanner")}</span>
    </div>
  );
}
