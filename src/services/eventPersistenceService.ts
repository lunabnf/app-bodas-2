import { supabaseConfig } from "./supabaseConfig";
import { getEventScope, type EventScope } from "./eventScopeService";

export class PersistenceError extends Error {}
export function reportPersistenceError(error: unknown) {
  persistenceError =
    error instanceof Error
      ? error.message
      : "No se pudo completar la operación.";
  notify();
}

type Documents = Record<string, unknown>;
export type EventSnapshot = {
  wedding: {
    id: string;
    slug: string;
    coupleLabel: string;
    plan?: "free" | "pro" | "premium";
  };
  revision: number;
  documents: Documents;
};
type LoadedState = {
  scope: EventScope;
  revision: number;
  documents: Documents;
};
let loaded: LoadedState | null = null;
let transaction: {
  state: LoadedState;
  dirty: Set<string>;
  before: Documents;
  rollback: Array<() => Promise<void>>;
} | null = null;
let busy = false;
let persistenceError = "";
const listeners = new Set<() => void>();
export const subscribePersistence = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
let status = { busy, error: persistenceError };
export const getPersistenceStatus = () => status;
function notify() {
  status = { busy, error: persistenceError };
  listeners.forEach((fn) => fn());
}
export function clearPersistenceError() {
  persistenceError = "";
  notify();
}
export function resetEventPersistence() {
  loaded = null;
}
export function hydrateEventPersistence(
  scope: EventScope,
  snapshot: EventSnapshot,
) {
  loaded = {
    scope,
    revision: snapshot.revision,
    documents: structuredClone(snapshot.documents),
  };
}
function stateFor(key: string) {
  const scope = getEventScope();
  if (
    !loaded ||
    loaded.scope.eventId !== scope.eventId ||
    !key.endsWith(`::${scope.eventId}`)
  ) {
    throw new Error("El almacenamiento no pertenece a la boda abierta.");
  }
  if (transaction && transaction.state !== loaded)
    throw new Error("La boda ha cambiado durante la operación.");
  return loaded;
}
export function isRemoteEventKey(key: string) {
  return supabaseConfig.enabled && key.includes("::");
}
export function readEventValue(key: string): unknown {
  const state = stateFor(key);
  return structuredClone(state.documents[key.slice(0, key.lastIndexOf("::"))]);
}
export function writeEventValue(key: string, value: unknown, dirty = true) {
  const state = stateFor(key);
  const name = key.slice(0, key.lastIndexOf("::"));
  state.documents[name] = structuredClone(value);
  if (transaction && dirty) {
    if (transaction.state !== state)
      throw new Error("La boda ha cambiado durante el guardado.");
    transaction.dirty.add(name);
  }
  // Read-time normalization/defaults are cache-only, not silent remote writes.
}
export function assertPersistenceScope() {
  const scope = getEventScope();
  stateFor(`check::${scope.eventId}`);
  return scope;
}
export async function fetchEventSnapshot(
  slug: string,
  admin: boolean,
  token: string | null,
): Promise<EventSnapshot> {
  const client = supabaseConfig.client;
  if (!client) throw new Error("Configura Supabase para abrir bodas reales.");
  const { data, error } = await client.rpc("get_wedding_state", {
    p_slug: slug,
    p_admin: admin,
    p_token: token,
  });
  if (error || !data)
    throw new Error(error?.message ?? "Boda o invitación no disponible.");
  return data as EventSnapshot;
}
export function onPersistenceRollback(action: () => Promise<void>) {
  transaction?.rollback.push(action);
}

export async function persistEventAction<T>(
  action: () => T | Promise<T>,
): Promise<T> {
  if (!supabaseConfig.enabled) return action();
  if (busy) throw new Error("Hay un guardado en curso. Espera a que termine.");
  const scope = getEventScope();
  if (!loaded || loaded.scope.eventId !== scope.eventId)
    throw new Error("La boda no está cargada.");
  const state = loaded;
  const tx = {
    state,
    before: structuredClone(state.documents),
    dirty: new Set<string>(),
    rollback: [] as Array<() => Promise<void>>,
  };
  transaction = tx;
  busy = true;
  persistenceError = "";
  notify();
  try {
    const result = await action();
    if (getEventScope().eventId !== scope.eventId || loaded !== state)
      throw new Error("La boda ha cambiado. No se ha guardado.");
    if (tx.dirty.size) {
      const changes = Object.fromEntries(
        [...tx.dirty].map((key) => [key, state.documents[key]]),
      );
      const { data, error } = await supabaseConfig.client!.rpc(
        "save_wedding_state",
        {
          p_wedding_id: scope.eventId,
          p_revision: state.revision,
          p_changes: changes,
          p_admin: scope.admin,
          p_token: scope.token,
        },
      );
      if (error)
        throw new Error(
          error.message.includes("conflict")
            ? "Otra sesión ha cambiado esta boda. Recarga antes de guardar para no sobrescribir sus cambios."
            : `No se ha podido confirmar el guardado. Recarga los datos: ${error.message}`,
        );
      if (!data || typeof data.revision !== "number" || !data.documents)
        throw new Error("El servidor no ha confirmado el guardado.");
      state.revision = data.revision;
      state.documents = structuredClone(data.documents);
    }
    return result;
  } catch (error) {
    state.documents = tx.before;
    await Promise.allSettled(tx.rollback.map((rollback) => rollback()));
    persistenceError =
      error instanceof Error ? error.message : "No se ha podido guardar.";
    throw new PersistenceError(persistenceError);
  } finally {
    transaction = null;
    busy = false;
    notify();
  }
}
export function persistentAction<Args extends unknown[], Result>(
  fn: (...args: Args) => Result,
) {
  return (...args: Args): Promise<Awaited<Result>> =>
    persistEventAction(() => fn(...args)) as Promise<Awaited<Result>>;
}
