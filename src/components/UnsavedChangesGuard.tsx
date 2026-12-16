import { useCallback, useEffect, useRef } from "react";
import { useBeforeUnload, useBlocker } from "react-router-dom";

/** Keeps unsaved edits on internal navigation, and requests the browser's close warning. */
export default function UnsavedChangesGuard({ dirty }: { dirty: boolean }) {
  const blocker = useBlocker(dirty);
  const dialogRef = useRef<HTMLDialogElement>(null);
  useBeforeUnload(useCallback((event: BeforeUnloadEvent) => {
    if (!dirty) return;
    event.preventDefault();
    event.returnValue = "";
  }, [dirty]));

  useEffect(() => {
    const dialog = dialogRef.current;
    if (blocker.state === "blocked") dialog?.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, [blocker.state]);

  return (
    <>
      {dirty && <p role="status" className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900">Tienes cambios sin guardar.</p>}
      <dialog ref={dialogRef} aria-labelledby="unsaved-title" aria-describedby="unsaved-description"
        className="m-auto w-[min(90vw,28rem)] rounded-2xl border border-slate-200 bg-white p-5 text-slate-900 shadow-xl backdrop:bg-black/40"
        onCancel={(event) => { event.preventDefault(); if (blocker.state === "blocked") blocker.reset(); }}>
        <h2 id="unsaved-title" className="text-lg font-semibold">¿Salir sin guardar?</h2>
        <p id="unsaved-description" className="mt-2 text-sm">Los cambios de esta pantalla todavía no se han guardado. Puedes volver para guardarlos o salir y descartarlos.</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button autoFocus type="button" className="app-button-primary" onClick={() => { if (blocker.state === "blocked") blocker.reset(); }}>Seguir editando</button>
          <button type="button" className="app-button-secondary" onClick={() => { if (blocker.state === "blocked") blocker.proceed(); }}>Salir sin guardar</button>
        </div>
      </dialog>
    </>
  );
}
