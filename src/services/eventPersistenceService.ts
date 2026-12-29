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

// Guest projections contain only this invitation. Never rebase admin documents
// or replay an action (it may create IDs, upload assets or have other effects).
function guestRetryChanges(before: Documents, changes: Documents, latest: Documents, token: string): Documents | null {
  const keys = Object.keys(changes).filter(k => k !== "wedding_actividad" && k !== "wedding.logs");
  const chat = "wedding.chat.messages";
  if (keys.length === 1 && keys[0] === chat) {
    const old = before[chat] ?? [];
    const next = changes[chat];
    const remote = latest[chat];
    if (!Array.isArray(old) || !Array.isArray(next) || !Array.isArray(remote)) return null;
    const known = new Set(old.map(m => m.id));
    const added = next.filter(m => !known.has(m.id));
    const message = added[0];
    if (added.length !== 1 || next.length !== old.length + 1 ||
        !message?.id || message.authorToken !== token || remote.some(m => m.id === message.id)) return null;
    // The server appends guest messages. Only send the new one.
    return { [chat]: [message] };
  }
  // The server merges these by owner and checks trip capacity again, so an unrelated save must not block them.
  const ownRequests = ["wedding.transportes.requests", "wedding.alojamientos.requests"];
  if (keys.length > 0 && keys.every(k => ownRequests.includes(k))) {
    const unchanged = keys.every(k => JSON.stringify(before[k] ?? []) === JSON.stringify(latest[k] ?? []));
    return unchanged ? Object.fromEntries(keys.map(k => [k, changes[k]])) : null;
  }
  const invitation = ["wedding.invitados", "wedding.invitations", "wedding.rsvps"];
  if (!invitation.every(k => keys.includes(k)) ||
      !keys.every(k => invitation.includes(k) || k === "wedding.tables" || k === "wedding.guest-budget")) return null;
  if (invitation.some(k => JSON.stringify(before[k]) !== JSON.stringify(latest[k]))) return null;
  // Seats and budget are computed by the database, never from stale client data.
  return Object.fromEntries(invitation.map(k => [k, changes[k]]));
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
      const save = (revision: number, documents: Documents) =>
        supabaseConfig.client!.rpc("save_wedding_state", {
          p_wedding_id: scope.eventId,
          p_revision: revision,
          p_changes: documents,
          p_admin: scope.admin,
          p_token: scope.token,
        });
      const assertCurrent = () => {
        if (loaded !== state || getEventScope() !== scope ||
            state.scope.admin !== scope.admin || state.scope.token !== scope.token)
          throw new Error("La boda o la sesión ha cambiado.");
      };
      assertCurrent();
      let response = await save(state.revision, changes);
      assertCurrent();
      if (response.error?.message === "revision conflict" && !scope.admin && scope.token && !tx.rollback.length) {
        const latest = await fetchEventSnapshot(scope.slug, false, scope.token);
        assertCurrent();
        if (latest.wedding.id === scope.eventId && latest.revision > state.revision) {
          const retry = guestRetryChanges(tx.before, changes, latest.documents, scope.token);
          if (retry) {
            response = await save(latest.revision, retry);
            assertCurrent();
          }
        }
      }
      const { data, error } = response;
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
