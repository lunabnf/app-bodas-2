import { useCallback, useEffect, useState } from "react";
import { confirmDialog } from "../lib/browser";
import type { ContentStore } from "../services/platformContentService";

/** Carga, guarda y restaura un contenido comercial. `form` es null hasta que termina la carga. */
export function useContentEditor<T>(store: ContentStore<T>) {
  const [form, setStoredForm] = useState<T | null>(null);
  const [savedAt, setSavedAt] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(true);

  const run = useCallback(async (action: () => Promise<T>, saved: boolean) => {
    setBusy(true);
    setError("");
    setSavedAt("");
    try {
      setStoredForm(await action());
      if (saved) setSavedAt(new Date().toLocaleTimeString());
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : "No se pudo completar la operación.");
    } finally {
      setBusy(false);
    }
  }, []);

  useEffect(() => { void run(store.load, false); }, [run, store]);

  return {
    form,
    savedAt,
    error,
    busy,
    setForm: (update: (previous: T) => T) =>
      setStoredForm((current) => (current === null ? current : update(current))),
    save: () => (form === null ? undefined : void run(() => store.save(form), true)),
    reload: () => void run(store.load, false),
    reset: () => {
      if (confirmDialog("Se sustituirán los textos publicados por los originales. ¿Continuar?"))
        void run(store.reset, true);
    },
  };
}
