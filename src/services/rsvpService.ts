import { z } from "zod";
import { guestRsvpSchema } from "../domain/schemas";
import { readStorageWithSchema, writeStorage } from "../lib/storage";
import type { GuestRsvp } from "../domain/rsvp";
import { scopedStorageKey } from "./eventScopeService";

const RSVP_COLLECTION_KEY = "wedding.rsvps";
const guestRsvpsSchema = z.array(guestRsvpSchema);

function readAllLocalRsvps(): GuestRsvp[] {
  const scopedCollectionKey = scopedStorageKey(RSVP_COLLECTION_KEY);
  const collection = readStorageWithSchema<GuestRsvp[]>(
    scopedCollectionKey,
    guestRsvpsSchema,
    []
  );
  return collection;
}

export async function guardarRSVP(data: GuestRsvp) {
  const all = await obtenerTodosLosRSVP();
  const index = all.findIndex((item) => item.guestToken === data.guestToken);
  const updated = [...all];

  if (index === -1) {
    updated.push(data);
  } else {
    updated[index] = data;
  }

  writeStorage(scopedStorageKey(RSVP_COLLECTION_KEY), updated);
    return true;
}

export async function obtenerRSVP(guestToken: string) {
  const all = readAllLocalRsvps();
    return all.find((item) => item.guestToken === guestToken) ?? null;
}

export async function obtenerTodosLosRSVP(): Promise<GuestRsvp[]> {
  return readAllLocalRsvps();
}

export async function borrarRSVP(guestToken: string) {
  const all = readAllLocalRsvps();
    const updated = all.filter((item) => item.guestToken !== guestToken);
    writeStorage(scopedStorageKey(RSVP_COLLECTION_KEY), updated);
    return true;
}
