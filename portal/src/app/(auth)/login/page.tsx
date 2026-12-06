"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { AlertCircle, Check, Copy, HelpCircle, Lock, Phone } from "lucide-react";
import {
  PortalApiError,
  requestOtp,
  setClientLocaleCookie,
  updateMyLanguagePreference,
  verifyOtp
} from "@/api/client";
import { useBranding } from "@/hooks/use-branding";
import type { Locale } from "@/i18n/config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger
} from "@/components/ui/dialog";
import { UtilityStrip } from "@/components/layout/utility-strip";

export default function LoginPage() {
  const t = useTranslations();
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { branding } = useBranding();

  const [step, setStep] = React.useState<"phone" | "otp">("phone");
  const [phone, setPhone] = React.useState("");
  const [otp, setOtp] = React.useState("");
  const [expiresInSeconds, setExpiresInSeconds] = React.useState(300);
  const [submitting, setSubmitting] = React.useState(false);
  const [fieldError, setFieldError] = React.useState<string | null>(null);
  const [apiError, setApiError] = React.useState<{ message: string; requestId?: string } | null>(null);
  const [cooldownSeconds, setCooldownSeconds] = React.useState(0);
  const [copiedId, setCopiedId] = React.useState(false);
  const [failedLogoUrl, setFailedLogoUrl] = React.useState<string | null>(null);
  const initialLocaleRef = React.useRef<Locale>(locale);

  const logoSrc =
    failedLogoUrl && failedLogoUrl === branding.logoUrl
      ? "/branding/logo-placeholder.svg"
      : branding.logoUrl || "/branding/logo-placeholder.svg";

  React.useEffect(() => {
    if (cooldownSeconds <= 0) return;
    const timer = setInterval(() => {
      setCooldownSeconds((prev) => Math.max(0, prev - 1));
    }, 1000);
    return () => clearInterval(timer);
  }, [cooldownSeconds]);

  const handleApiError = (err: unknown) => {
    if (err instanceof PortalApiError) {
      const { normalized } = err;
      if (normalized.status === 429 || normalized.code === "TOO_MANY_REQUESTS") {
        const wait = normalized.retryAfterSeconds ?? 60;
        setCooldownSeconds(wait);
        setApiError({
          message: t("login.rateLimited", { seconds: wait }),
          requestId: normalized.requestId
        });
        return;
      }
      setApiError({
        message: t(normalized.messageKey),
        requestId: normalized.requestId
      });
      return;
    }
    setApiError({ message: t("errors.UNKNOWN") });
  };

  const handleRequestOtp = async (event: React.FormEvent) => {
    event.preventDefault();
    setFieldError(null);
    setApiError(null);

    const trimmed = phone.trim();
    if (trimmed.length < 10 || trimmed.length > 15) {
      setFieldError(t("login.validation.phoneInvalid"));
      return;
    }

    setSubmitting(true);
    try {
      const res = await requestOtp(trimmed);
      setPhone(trimmed);
      setExpiresInSeconds(res.expiresInSeconds ?? 300);
      setStep("otp");
    } catch (err) {
      handleApiError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyOtp = async (event: React.FormEvent) => {
    event.preventDefault();
    setFieldError(null);
    setApiError(null);

    const trimmedOtp = otp.trim();
    if (!/^\d{6}$/.test(trimmedOtp)) {
      setFieldError(t("login.validation.otpInvalid"));
      return;
    }

    setSubmitting(true);
    try {
      const result = await verifyOtp(phone.trim(), trimmedOtp);
      if (locale !== initialLocaleRef.current) {
        await updateMyLanguagePreference(locale).catch(() => undefined);
      } else if (result.user?.language === "en" || result.user?.language === "mr") {
        setClientLocaleCookie(result.user.language);
      }
      router.push("/overview");
      router.refresh();
    } catch (err) {
      handleApiError(err);
    } finally {
      setSubmitting(false);
    }
  };

  const handleCopyRequestId = async () => {
    if (!apiError?.requestId || !navigator.clipboard) return;
    await navigator.clipboard.writeText(apiError.requestId);
    setCopiedId(true);
    setTimeout(() => setCopiedId(false), 2000);
  };

  const corpEn = branding.corporationNameEn || "Municipal Civic Corporation";
  const corpMr = branding.corporationNameMr || "महानगरपालिका नागरी सेवा";
  const portalTitle =
    locale === "mr"
      ? branding.portalTitleMr || "नागरी तक्रार निवारण पोर्टल"
      : branding.portalTitleEn || "Civic Operations Portal";

  return (
    <div className="flex min-h-screen flex-col bg-bg text-text overflow-x-clip">
      <UtilityStrip skipHref="#login-main" />

      <div className="grid flex-1 lg:grid-cols-12">
        <aside className="flex flex-col justify-between bg-primary p-8 text-text-on-primary lg:col-span-5 lg:p-12">
          <div className="space-y-6">
            <div className="flex h-14 w-14 items-center justify-center rounded-[var(--radius-card)] bg-surface p-2 text-primary">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={logoSrc}
                alt={corpEn}
                width={40}
                height={40}
                onError={() => {
                  if (branding.logoUrl && logoSrc !== "/branding/logo-placeholder.svg") {
                    setFailedLogoUrl(branding.logoUrl);
                  }
                }}
                className="h-10 w-10 object-contain"
              />
            </div>

            <div className="space-y-2">
              <p className="text-xl font-semibold leading-snug text-text-on-primary break-words">
                {corpEn}
              </p>
              <p className="text-base font-medium leading-snug text-text-on-primary/90 break-words">
                {corpMr}
              </p>
              <p className="pt-1 text-sm font-medium text-text-on-primary/85">{portalTitle}</p>
            </div>

            <p className="max-w-md text-sm leading-relaxed text-text-on-primary/90">
              {t("login.panelTagline")}
            </p>
          </div>

          <div className="pt-8 text-xs text-text-on-primary/80">
            <Link
              href="/accessibility"
              className="underline underline-offset-4 hover:text-text-on-primary"
            >
              {t("common.accessibilityStatement")}
            </Link>
          </div>
        </aside>

        <main
          id="login-main"
          tabIndex={-1}
          className="flex flex-col items-center justify-center p-6 sm:p-10 lg:col-span-7"
        >
          <div className="w-full max-w-md rounded-[var(--radius-card)] border border-border bg-surface p-6 sm:p-8">
            <div className="space-y-2">
              <h1 className="text-xl font-semibold text-text">{t("login.heading")}</h1>
              <p className="text-sm text-text-muted">{t("login.subtitle")}</p>
            </div>

            {apiError ? (
              <div
                role="alert"
                data-testid="login-api-error"
                className="mt-5 rounded-[var(--radius-control)] border border-danger/30 bg-danger-subtle p-3.5 text-sm text-text"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.5} aria-hidden="true" />
                  <div className="min-w-0 flex-1 space-y-1">
                    <p className="font-medium text-danger break-words">{apiError.message}</p>
                    {apiError.requestId ? (
                      <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted">
                        <span className="tabular-nums break-all">
                          {t("common.requestIdLabel")}: {apiError.requestId}
                        </span>
                        <button
                          type="button"
                          onClick={handleCopyRequestId}
                          aria-label={t("common.copyRequestId")}
                          className="inline-flex items-center gap-1 rounded border border-border bg-surface px-1.5 py-0.5 text-xs text-text cursor-pointer"
                        >
                          {copiedId ? (
                            <Check className="h-3 w-3 text-success" strokeWidth={1.5} aria-hidden="true" />
                          ) : (
                            <Copy className="h-3 w-3" strokeWidth={1.5} aria-hidden="true" />
                          )}
                          <span>{copiedId ? t("common.copied") : t("common.copy")}</span>
                        </button>
                      </div>
                    ) : null}
                  </div>
                </div>
              </div>
            ) : null}

            {step === "phone" ? (
              <form onSubmit={handleRequestOtp} className="mt-6 space-y-5" noValidate>
                <div className="space-y-1.5">
                  <Label htmlFor="login-phone" requiredMark>
                    {t("login.phoneLabel")}
                  </Label>
                  <div className="relative">
                    <Phone
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <Input
                      id="login-phone"
                      name="phone"
                      type="tel"
                      autoComplete="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder={t("login.phonePlaceholder")}
                      hasError={Boolean(fieldError)}
                      aria-describedby={fieldError ? "phone-error phone-hint" : "phone-hint"}
                      className="pl-9 tabular-nums"
                    />
                  </div>
                  <p id="phone-hint" className="text-xs text-text-muted">
                    {t("login.phoneHint")}
                  </p>
                  {fieldError ? (
                    <p id="phone-error" className="text-xs font-medium text-danger" role="alert">
                      {fieldError}
                    </p>
                  ) : null}
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  disabled={submitting || cooldownSeconds > 0}
                  data-testid="request-otp-button"
                >
                  {submitting ? t("login.sendingOtp") : t("login.requestOtp")}
                </Button>
              </form>
            ) : (
              <form onSubmit={handleVerifyOtp} className="mt-6 space-y-5" noValidate>
                <p className="rounded-[var(--radius-control)] border border-border bg-primary-subtle px-3 py-2 text-xs text-text">
                  {t("login.otpSentTo", {
                    phone,
                    minutes: Math.max(1, Math.round(expiresInSeconds / 60))
                  })}
                </p>

                <div className="space-y-1.5">
                  <Label htmlFor="login-otp" requiredMark>
                    {t("login.otpLabel")}
                  </Label>
                  <div className="relative">
                    <Lock
                      className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-muted"
                      strokeWidth={1.5}
                      aria-hidden="true"
                    />
                    <Input
                      id="login-otp"
                      name="otp"
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      maxLength={6}
                      value={otp}
                      onChange={(e) => setOtp(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder={t("login.otpPlaceholder")}
                      hasError={Boolean(fieldError)}
                      aria-describedby={fieldError ? "otp-error" : undefined}
                      className="pl-9 tabular-nums tracking-widest"
                    />
                  </div>
                  {fieldError ? (
                    <p id="otp-error" className="text-xs font-medium text-danger" role="alert">
                      {fieldError}
                    </p>
                  ) : null}
                </div>

                <Button
                  type="submit"
                  variant="primary"
                  className="w-full"
                  disabled={submitting || cooldownSeconds > 0}
                  data-testid="verify-otp-button"
                >
                  {submitting ? t("login.verifyingOtp") : t("login.verifyOtp")}
                </Button>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    onClick={() => {
                      setStep("phone");
                      setOtp("");
                      setFieldError(null);
                      setApiError(null);
                    }}
                    className="font-medium text-primary hover:underline cursor-pointer"
                  >
                    {t("login.changePhone")}
                  </button>
                  <button
                    type="button"
                    disabled={submitting || cooldownSeconds > 0}
                    onClick={() => {
                      void handleRequestOtp({
                        preventDefault: () => undefined
                      } as React.FormEvent);
                    }}
                    className="font-medium text-primary hover:underline disabled:opacity-50 cursor-pointer"
                  >
                    {t("login.resendOtp")}
                  </button>
                </div>
              </form>
            )}

            <div className="mt-6 border-t border-border pt-4">
              <Dialog>
                <DialogTrigger asChild>
                  <button
                    type="button"
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-primary hover:underline cursor-pointer"
                  >
                    <HelpCircle className="h-3.5 w-3.5" strokeWidth={1.5} aria-hidden="true" />
                    <span>{t("login.accessHelpLink")}</span>
                  </button>
                </DialogTrigger>
                <DialogContent closeLabel={t("common.close")}>
                  <DialogHeader>
                    <DialogTitle>{t("login.accessHelpTitle")}</DialogTitle>
                    <DialogDescription>{t("login.accessHelpBody")}</DialogDescription>
                  </DialogHeader>
                </DialogContent>
              </Dialog>
            </div>
          </div>
        </main>
      </div>
    </div>
  );
}
