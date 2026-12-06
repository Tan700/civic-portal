/**
 * Formats an ISO timestamp or Date as dd/MM/yyyy using Western (Latin) digits.
 * Per PRD §7: "Dates as dd/MM/yyyy, Western digits by default".
 */
export function formatDateDDMMYYYY(input: string | Date | null | undefined): string {
  if (!input) return "—";
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return "—";

  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = String(date.getFullYear());
  return `${day}/${month}/${year}`;
}

/**
 * Formats date and time as dd/MM/yyyy, HH:mm using Western digits.
 */
export function formatDateTimeDDMMYYYY(input: string | Date | null | undefined): string {
  if (!input) return "—";
  const date = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(date.getTime())) return "—";

  const datePart = formatDateDDMMYYYY(date);
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  return `${datePart}, ${hours}:${minutes}`;
}
