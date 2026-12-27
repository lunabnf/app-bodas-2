const HAS_TIME_ZONE = /(?:Z|[+-]\d{2}:?\d{2})$/i;

/**
 * Convierte el valor de un <input type="datetime-local"> (hora del dispositivo, sin zona)
 * en un instante UTC. Los valores que ya indican su zona se conservan.
 */
export function dateTimeLocalToInstant(value: string): string | null {
  if (HAS_TIME_ZONE.test(value)) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

/** Convierte un instante en la hora del dispositivo, con el formato que espera el campo. */
export function instantToDateTimeLocal(value: string | null | undefined): string {
  if (!value || !HAS_TIME_ZONE.test(value)) return value ?? "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const pad = (part: number, length = 2) => String(part).padStart(length, "0");
  return `${pad(date.getFullYear(), 4)}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone;
}
