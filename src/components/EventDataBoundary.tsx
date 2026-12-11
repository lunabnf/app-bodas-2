import {
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useParams } from "react-router-dom";
import { useAuth } from "../store/useAuth";
import {
  activateEventScope,
  clearEventScope,
  type EventScope,
} from "../services/eventScopeService";
import {
  fetchEventSnapshot,
  hydrateEventPersistence,
  resetEventPersistence,
  subscribePersistence,
  getPersistenceStatus,
  clearPersistenceError,
  PersistenceError,
} from "../services/eventPersistenceService";
import { supabaseConfig } from "../services/supabaseConfig";
import {
  applyAppearanceSettings,
  defaultAppearanceSettings,
  getAppearanceSettings,
} from "../services/appearanceService";

export default function EventDataBoundary({
  children,
  admin = false,
}: {
  children: ReactNode;
  admin?: boolean;
}) {
  const { slug = "demo", token: routeToken } = useParams();
  const normalized = slug.trim().toLowerCase();
  const guest = useAuth((state) => state.invitado);
  const guestSlug = useAuth((state) => state.currentEventSlug);
  const token =
    routeToken ??
    (!admin && guestSlug === normalized ? (guest?.token ?? null) : null);
  const key = `${normalized}:${admin}:${token ?? ""}`;
  const [ready, setReady] = useState("");
  const [error, setError] = useState("");
  const [reload, setReload] = useState(0);
  const persistence = useSyncExternalStore(
    subscribePersistence,
    getPersistenceStatus,
  );

  useEffect(() => {
    const handled = (event: PromiseRejectionEvent) => {
      if (event.reason instanceof PersistenceError) event.preventDefault();
    };
    window.addEventListener("unhandledrejection", handled);
    return () => window.removeEventListener("unhandledrejection", handled);
  }, []);

  useEffect(() => {
    let cancelled = false;
    setError("");
    if (!admin && useAuth.getState().currentEventSlug !== normalized)
      useAuth.getState().clearGuestContext();
    void (async () => {
      if (!supabaseConfig.enabled) {
        if (normalized !== "demo")
          throw new Error("Configura Supabase para abrir bodas reales.");
        activateEventScope({
          eventId: "evt-demo",
          slug: "demo",
          coupleLabel: "Boda Demo",
          admin,
          token,
        });
      } else {
        const snapshot = await fetchEventSnapshot(normalized, admin, token);
        if (cancelled) return;
        const scope: EventScope = {
          eventId: snapshot.wedding.id,
          slug: normalized,
          coupleLabel: snapshot.wedding.coupleLabel,
          ...(snapshot.wedding.plan ? { plan: snapshot.wedding.plan } : {}),
          admin,
          token,
        };
        activateEventScope(scope);
        hydrateEventPersistence(scope, snapshot);
      }
      if (!cancelled) {
        applyAppearanceSettings(getAppearanceSettings());
        setReady(key);
      }
    })().catch((reason) => {
      if (!cancelled)
        setError(
          reason instanceof Error
            ? reason.message
            : "No se pudo cargar la boda.",
        );
    });
    return () => {
      cancelled = true;
      clearEventScope();
      resetEventPersistence();
      applyAppearanceSettings(defaultAppearanceSettings);
    };
  }, [key, normalized, admin, token, reload]);

  if (error)
    return (
      <section className="p-8">
        <p role="alert">{error}</p>
        <button
          className="app-button-primary mt-4"
          onClick={() => setReload((n) => n + 1)}
        >
          Reintentar
        </button>
      </section>
    );
  if (ready !== key)
    return (
      <p className="p-8" role="status">
        Cargando los datos de la boda…
      </p>
    );
  return (
    <>
      {persistence.error && (
        <div
          role="alert"
          className="sticky top-0 z-50 bg-red-50 p-4 text-red-900"
        >
          {persistence.error}{" "}
          <button
            onClick={() => {
              clearPersistenceError();
              setReady("");
              setReload((n) => n + 1);
            }}
          >
            Recargar datos
          </button>
        </div>
      )}
      {persistence.busy && (
        <div
          className="fixed inset-0 z-[100] grid place-items-center bg-black/20"
          role="status"
        >
          Guardando…
        </div>
      )}
      <div key={key + ":" + reload}>{children}</div>
    </>
  );
}
