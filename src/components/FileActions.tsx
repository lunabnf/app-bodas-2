import { useState } from "react";
import { canViewDataUrl, downloadDataUrl, openDataUrl } from "../lib/blobFiles";

export default function FileActions({ dataUrl, name, className }: {
  dataUrl: string;
  name: string;
  className: string;
}) {
  const [error, setError] = useState("");

  function run(action: () => void) {
    setError("");
    try {
      action();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "No se pudo abrir el archivo.");
    }
  }

  return (
    <>
      {canViewDataUrl(dataUrl) ? (
        <button type="button" className={className} aria-label={`Ver ${name}`} onClick={() => run(() => openDataUrl(dataUrl))}>
          Ver
        </button>
      ) : null}
      <button type="button" className={className} aria-label={`Descargar ${name}`} onClick={() => run(() => downloadDataUrl(dataUrl, name))}>
        Descargar
      </button>
      {error ? <p role="alert" className="w-full text-sm text-red-700">{error}</p> : null}
    </>
  );
}
