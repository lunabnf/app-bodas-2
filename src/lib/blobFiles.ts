import { createBrowserElement } from "./browser";

/**
 * Una URL blob comparte origen con la app. Solo se abren formatos que el navegador
 * no ejecuta: un SVG o un HTML subido podría lanzar scripts con la sesión del usuario.
 */
const VIEWABLE_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/bmp",
  "application/pdf",
]);
const REVOKE_DELAY_MS = 60_000;

function dataUrlType(dataUrl: string) {
  return /^data:([^;,]*)/i.exec(dataUrl)?.[1]?.trim().toLowerCase() ?? "";
}

export function canViewDataUrl(dataUrl: string) {
  return VIEWABLE_TYPES.has(dataUrlType(dataUrl));
}

export function dataUrlToBlob(dataUrl: string): Blob {
  const comma = dataUrl.indexOf(",");
  if (!/^data:/i.test(dataUrl) || comma === -1) throw new Error("El archivo no está disponible.");

  const body = dataUrl.slice(comma + 1);
  const type = canViewDataUrl(dataUrl) ? dataUrlType(dataUrl) : "application/octet-stream";
  try {
    if (!/;base64$/i.test(dataUrl.slice(0, comma))) {
      return new Blob([decodeURIComponent(body)], { type });
    }
    const binary = atob(body);
    const bytes = new Uint8Array(binary.length);
    for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
    return new Blob([bytes], { type });
  } catch {
    throw new Error("El archivo está dañado y no se puede abrir.");
  }
}

function followBlobUrl(dataUrl: string, configure: (link: HTMLAnchorElement) => void) {
  const url = URL.createObjectURL(dataUrlToBlob(dataUrl));
  const link = createBrowserElement("a");
  if (link) {
    link.href = url;
    configure(link);
    document.body.append(link);
    link.click();
    link.remove();
  }
  // Se deja tiempo para que la pestaña o la descarga lean el contenido antes de liberarlo.
  setTimeout(() => URL.revokeObjectURL(url), REVOKE_DELAY_MS);
}

export function openDataUrl(dataUrl: string) {
  if (!canViewDataUrl(dataUrl)) throw new Error("Este formato no se puede previsualizar. Descárgalo.");
  followBlobUrl(dataUrl, (link) => {
    link.target = "_blank";
    link.rel = "noopener noreferrer";
  });
}

export function downloadDataUrl(dataUrl: string, name: string) {
  followBlobUrl(dataUrl, (link) => {
    link.download = name || "archivo";
  });
}
