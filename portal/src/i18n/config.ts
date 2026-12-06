export const SUPPORTED_LOCALES = ["en", "mr"] as const;
export type Locale = (typeof SUPPORTED_LOCALES)[number];
export const DEFAULT_LOCALE: Locale = "en";
export const LOCALE_COOKIE_NAME = "civic_portal_locale";

export function isSupportedLocale(value: string | undefined | null): value is Locale {
  return value === "en" || value === "mr";
}
