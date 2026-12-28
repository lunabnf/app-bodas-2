/** Mensaje para el organizador; el navegador describe la falta de espacio en inglés y con claves internas. */
export function saveErrorMessage(error: unknown, fallback: string): string {
  if (error instanceof DOMException && error.name === "QuotaExceededError")
    return "No queda espacio en este navegador. Usa un archivo más pequeño o elimina otros.";
  return error instanceof Error ? error.message : fallback;
}
