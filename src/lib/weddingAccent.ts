import type { CSSProperties } from "react";

const DARK = "#181817";
const LIGHT = "#f8f7f3";
/** Valor inicial de los ajustes: equivale a no haber elegido color. */
const UNSET_COLOR = "#ffffff";

function luminance(hex: string) {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(first: string, second: string) {
  const [light = 0, dark = 0] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
}

/** Variables CSS del color de la boda, con el texto que mejor se lee encima. */
export function getWeddingAccentStyle(color: string): CSSProperties {
  const accent = color.trim().toLowerCase();
  if (!/^#[0-9a-f]{6}$/.test(accent) || accent === UNSET_COLOR) return {};

  const ink = contrastRatio(accent, LIGHT) >= contrastRatio(accent, DARK) ? LIGHT : DARK;
  return {
    "--wedding-accent": accent,
    "--wedding-accent-ink": ink,
    // Un color claro se confundiría con el fondo: el borde oscuro delimita el botón.
    "--wedding-accent-line": ink === DARK ? DARK : accent,
  } as CSSProperties;
}
