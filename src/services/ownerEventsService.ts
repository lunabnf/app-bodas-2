import { supabaseConfig } from "./supabaseConfig";
import { z } from "zod";
import { createId } from "../lib/id";
import { readStorageWithSchema, writeStorage } from "../lib/storage";

export type OwnerEventPlan = "free" | "pro" | "premium";
export type OwnerEventStatus = "draft" | "active" | "paused";

export type OwnerEvent = {
  id: string;
  coupleLabel: string;
  slug: string;
  plan: OwnerEventPlan;
  status: OwnerEventStatus;
  adminEmail: string;
  createdAt: number;
  updatedAt: number;
};

const OWNER_EVENTS_KEY = "owner.events";

const ownerEventSchema = z.object({
  id: z.string(),
  coupleLabel: z.string(),
  slug: z.string(),
  plan: z.enum(["free", "pro", "premium"]),
  status: z.enum(["draft", "active", "paused"]),
  adminEmail: z.string().optional(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

const ownerEventsSchema = z.array(ownerEventSchema);

const defaultEvents: OwnerEvent[] = [
  {
    id: "evt-demo",
    coupleLabel: "Boda Demo",
    slug: "demo",
    plan: "free",
    status: "active",
    adminEmail: "demo@demo.com",
    createdAt: Date.now(),
    updatedAt: Date.now(),
  },
];

let remoteEvents: OwnerEvent[] = [];
async function remote(action: string, id: string | null = null, input: unknown = {}) {
  const { data, error } = await supabaseConfig.client!.rpc("manage_wedding", { p_action: action, p_id: id, p_input: input });
  if (error) throw new Error(error.message);
  return data;
}
export async function refreshOwnerEvents(): Promise<OwnerEvent[]> {
  if (!supabaseConfig.enabled) return listOwnerEvents();
  remoteEvents = [];
  const data = await remote("list");
  remoteEvents = ownerEventsSchema.parse(data) as OwnerEvent[];
  return remoteEvents;
}

function slugify(input: string): string {
  return input
    .toLowerCase()
    .trim()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)+/g, "");
}

function withDefaultEvents(events: OwnerEvent[]): OwnerEvent[] {
  if (events.length > 0) {
    const normalized = events.map((event) => ({
      ...event,
      adminEmail: event.adminEmail ?? `novios@${event.slug}.com`,
    }));
    writeStorage(OWNER_EVENTS_KEY, normalized);
    return normalized;
  }
  writeStorage(OWNER_EVENTS_KEY, defaultEvents);
  return defaultEvents;
}

export function listOwnerEvents(): OwnerEvent[] {
  if (supabaseConfig.enabled) return remoteEvents;
  const events = readStorageWithSchema<OwnerEvent[]>(
    OWNER_EVENTS_KEY,
    ownerEventsSchema,
    defaultEvents
  );
  return withDefaultEvents(events);
}

export function getOwnerEventById(eventId: string): OwnerEvent | null {
  const events = listOwnerEvents();
  return events.find((event) => event.id === eventId) ?? null;
}

export async function createOwnerEvent(input: {
  coupleLabel: string;
  plan: OwnerEventPlan;
  slug?: string;
  adminEmail?: string;
}): Promise<OwnerEvent> {
  if (!supabaseConfig.enabled) throw new Error("Configura Supabase para crear una boda real.");
  return await remote("create", null, { ...input, slug: slugify(input.slug || input.coupleLabel) }) as OwnerEvent;
}

export async function updateOwnerEventStatus(eventId: string, status: OwnerEventStatus): Promise<OwnerEvent[]> {
  if (supabaseConfig.enabled) { await remote("status", eventId, { status }); return refreshOwnerEvents(); }
  const current = listOwnerEvents();
  const next = current.map((event) =>
    event.id === eventId ? { ...event, status, updatedAt: Date.now() } : event
  );
  writeStorage(OWNER_EVENTS_KEY, next);
  return next;
}

export async function duplicateOwnerEvent(eventId: string): Promise<OwnerEvent | null> {
  if (supabaseConfig.enabled) return await remote("duplicate", eventId) as OwnerEvent;
  const current = listOwnerEvents();
  const source = current.find((event) => event.id === eventId);
  if (!source) return null;

  const now = Date.now();
  const baseSlug = slugify(`${source.slug}-copy`) || "boda-copia";
  let slug = baseSlug;
  let counter = 2;
  while (current.some((event) => event.slug === slug)) {
    slug = `${baseSlug}-${counter}`;
    counter += 1;
  }

  const duplicated: OwnerEvent = {
    ...source,
    id: createId(),
    coupleLabel: `${source.coupleLabel} (Copia)`,
    slug,
    status: "draft",
    createdAt: now,
    updatedAt: now,
  };

  const next = [duplicated, ...current];
  writeStorage(OWNER_EVENTS_KEY, next);
  return duplicated;
}

export async function deleteOwnerEvent(eventId: string): Promise<OwnerEvent[]> {
  if (supabaseConfig.enabled) { await remote("delete", eventId); return refreshOwnerEvents(); }
  const current = listOwnerEvents();
  const filtered = current.filter((event) => event.id !== eventId);
  const next = withDefaultEvents(filtered);
  writeStorage(OWNER_EVENTS_KEY, next);
  return next;
}

export function findOwnerEventBySlug(slug: string): OwnerEvent | null {
  const normalizedSlug = slugify(slug);
  if (!normalizedSlug) return null;
  return listOwnerEvents().find((event) => event.slug === normalizedSlug) ?? null;
}

// Remove legacy plaintext credentials without changing event data.
export function removeLegacyAdminCredentials() {
  try {
    const raw = localStorage.getItem(OWNER_EVENTS_KEY);
    if (!raw) return;
    const events: unknown = JSON.parse(raw);
    if (!Array.isArray(events)) return;
    for (const event of events) {
      if (event && typeof event === "object") delete event.adminPassword;
    }
    localStorage.setItem(OWNER_EVENTS_KEY, JSON.stringify(events));
  } catch { /* Do not overwrite malformed legacy data. */ }
}
