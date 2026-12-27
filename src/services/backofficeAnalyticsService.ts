import { z } from "zod";
import { isBrowser } from "../lib/browser";
import { readStorageWithSchema, sessionStore, writeStorage } from "../lib/storage";

const ANALYTICS_STORAGE_KEY = "backoffice.analytics.v1";
const SESSION_STORAGE_KEY = "backoffice.analytics.currentSession";
const MAX_SESSIONS = 80;
const MAX_ACTIONS_PER_SESSION = 120;

const actionSchema = z.object({
  id: z.string(),
  at: z.string(),
  type: z.literal("route_view"),
  path: z.string(),
});

const sessionSchema = z.object({
  id: z.string(),
  startedAt: z.string(),
  lastAt: z.string(),
  actions: z.array(actionSchema),
});

const analyticsSchema = z.object({
  sessions: z.array(sessionSchema),
});

export type AnalyticsAction = z.infer<typeof actionSchema>;
export type AnalyticsSession = z.infer<typeof sessionSchema>;

export type AnalyticsSnapshot = {
  sessions: AnalyticsSession[];
  totalVisits: number;
  totalActions: number;
};

function createId(prefix: string) {
  const randomPart = Math.random().toString(36).slice(2, 8);
  return `${prefix}_${Date.now()}_${randomPart}`;
}

function getDefaultStore() {
  return { sessions: [] as AnalyticsSession[] };
}

function loadStore() {
  const store = readStorageWithSchema(ANALYTICS_STORAGE_KEY, analyticsSchema, getDefaultStore());
  let changed = false;
  for (const session of store.sessions) {
    for (const action of session.actions) {
      const screen = screenPath(action.path);
      if (screen !== action.path) {
        action.path = screen;
        changed = true;
      }
    }
  }
  if (changed) saveStore(store.sessions);
  return store;
}

function saveStore(sessions: AnalyticsSession[]) {
  const trimmedSessions = sessions.slice(0, MAX_SESSIONS).map((session) => ({
    ...session,
    actions: session.actions.slice(-MAX_ACTIONS_PER_SESSION),
  }));
  writeStorage(ANALYTICS_STORAGE_KEY, { sessions: trimmedSessions });
}

function getOrCreateSessionId() {
  const current = sessionStore.getItem(SESSION_STORAGE_KEY);
  if (current) return current;
  const created = createId("visit");
  sessionStore.setItem(SESSION_STORAGE_KEY, created);
  return created;
}

// Solo se conservan segmentos conocidos. También se aplica al historial antiguo.
function screenPath(raw: string): string {
  const path = raw.split(/[?#]/)[0]?.toLowerCase() ?? "";
  if (["/", "/demo", "/pricing"].includes(path)) return path;
  const [, area, slug, page, section] = path.split("/");
  if (area === "backoffice") {
    return slug && ["dashboard", "marketing", "pricing", "weddings", "content", "settings"].includes(slug)
      ? "/backoffice/" + slug : "/backoffice";
  }
  if ((area !== "w" && area !== "evento") || !slug) return "/otra";
  if (page === "admin") {
    const sections = ["invitados", "programa", "alojamientos", "desplazamientos", "chat",
      "presupuesto", "ajustes", "actividad", "checklist", "agenda", "archivos", "ceremonia", "mesas", "musica"];
    return section && sections.includes(section) ? "/w/:slug/admin/" + section : "/w/:slug/admin";
  }
  const pages = ["programa", "rsvp", "alojamientos", "desplazamientos", "mesas", "chat", "musica", "fotos"];
  return page && pages.includes(page) ? "/w/:slug/" + page : "/w/:slug";
}

export function trackRouteView(raw: string) {
  const path = screenPath(raw);
  if (!isBrowser()) return;

  const sessionId = getOrCreateSessionId();
  if (!sessionId) return;

  const now = new Date().toISOString();
  const action: AnalyticsAction = {
    id: createId("action"),
    at: now,
    type: "route_view",
    path,
  };

  const store = loadStore();
  const sessionIndex = store.sessions.findIndex((session) => session.id === sessionId);

  if (sessionIndex === -1) {
    const createdSession: AnalyticsSession = {
      id: sessionId,
      startedAt: now,
      lastAt: now,
      actions: [action],
    };
    saveStore([createdSession, ...store.sessions]);
    return;
  }

  const currentSession = store.sessions[sessionIndex];
  if (!currentSession) {
    return;
  }
  const prevAction = currentSession.actions[currentSession.actions.length - 1];

  if (prevAction?.path === path) {
    const refreshedSession: AnalyticsSession = {
      ...currentSession,
      lastAt: now,
    };
    const sessions = [...store.sessions];
    sessions[sessionIndex] = refreshedSession;
    saveStore(sessions);
    return;
  }

  const updatedSession: AnalyticsSession = {
    ...currentSession,
    lastAt: now,
    actions: [...currentSession.actions, action],
  };

  const sessions = [...store.sessions];
  sessions[sessionIndex] = updatedSession;
  saveStore(sessions);
}

export function getAnalyticsSnapshot(): AnalyticsSnapshot {
  const store = loadStore();
  const totalActions = store.sessions.reduce((sum, session) => sum + session.actions.length, 0);
  return {
    sessions: store.sessions,
    totalVisits: store.sessions.length,
    totalActions,
  };
}

export function clearAnalyticsSnapshot() {
  if (typeof window === "undefined") return;
  writeStorage(ANALYTICS_STORAGE_KEY, getDefaultStore());
}
