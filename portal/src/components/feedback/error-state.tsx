"use client";

import * as React from "react";
import { AlertCircle, Check, Copy, RotateCcw } from "lucide-react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { PortalApiError } from "@/api/client";

interface ErrorStateProps {
  error?: unknown;
  title?: string;
  onRetry?: () => void;
}

export function ErrorState({ error, title, onRetry }: ErrorStateProps) {
  const t = useTranslations();
  const [copied, setCopied] = React.useState(false);

  const normalized = error instanceof PortalApiError ? error.normalized : null;
  const message = normalized ? t(normalized.messageKey) : title || t("states.errorTitle");
  const requestId = normalized?.requestId;

  const handleCopy = async () => {
    if (!requestId || typeof navigator === "undefined" || !navigator.clipboard) return;
    await navigator.clipboard.writeText(requestId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div
      role="alert"
      className="flex flex-col gap-3 rounded-[var(--radius-card)] border border-danger/30 bg-danger-subtle p-5 text-text"
    >
      <div className="flex items-start gap-3">
        <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-danger" strokeWidth={1.5} aria-hidden="true" />
        <div className="min-w-0 flex-1 space-y-1">
          <p className="text-sm font-semibold text-danger">{t("states.errorTitle")}</p>
          <p className="text-sm text-text break-words">{message}</p>
          {requestId ? (
            <div className="flex flex-wrap items-center gap-2 pt-1 text-xs text-text-muted">
              <span className="tabular-nums break-all">
                {t("common.requestIdLabel")}: {requestId}
              </span>
              <button
                type="button"
                onClick={handleCopy}
                aria-label={t("common.copyRequestId")}
                className="inline-flex items-center gap-1 rounded-[var(--radius-control)] border border-border bg-surface px-2 py-0.5 text-xs font-medium text-text hover:bg-surface-muted cursor-pointer"
              >
                {copied ? (
                  <Check className="h-3 w-3 text-success" strokeWidth={1.5} aria-hidden="true" />
                ) : (
                  <Copy className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                )}
                <span>{copied ? t("common.copied") : t("common.copy")}</span>
              </button>
            </div>
          ) : null}
        </div>
      </div>
      {onRetry ? (
        <div>
          <Button variant="secondary" size="sm" onClick={onRetry}>
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
            <span>{t("common.retry")}</span>
          </Button>
        </div>
      ) : null}
    </div>
  );
}
