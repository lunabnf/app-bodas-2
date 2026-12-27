import { z } from "zod";

const emailSchema = z.email();

/** Devuelve un enlace tel: o null si el texto no parece un teléfono. */
export function phoneHref(value: string): string | null {
  const phone = value.trim();
  if (!/^\(?\+?[\d\s().-]+$/.test(phone)) return null;
  const digits = phone.replace(/\D/g, "");
  if (digits.length < 6 || digits.length > 15) return null;
  return `tel:${phone.includes("+") ? "+" : ""}${digits}`;
}

/** Devuelve un enlace mailto: o null si el correo no es válido. */
export function emailHref(value: string): string | null {
  const email = value.trim();
  return emailSchema.safeParse(email).success ? `mailto:${encodeURIComponent(email).replace("%40", "@")}` : null;
}
