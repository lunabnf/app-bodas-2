import { isRemoteEventKey, readEventValue, writeEventValue } from "../services/eventPersistenceService";
import type { z } from "zod";

export function readStorageWithSchema<T>(
  key: string,
  schema: z.ZodTypeAny,
  fallback: T
): T {
  if (isRemoteEventKey(key)) {
    const value = readEventValue(key);
    if (value === undefined) return structuredClone(fallback);
    const result = schema.safeParse(value);
    if (!result.success) throw new Error(`Datos inválidos en ${key.split("::")[0]}. No se han sobrescrito.`);
    return result.data as T;
  }
  const raw = localStorage.getItem(key);
  if (!raw) return fallback;

  try {
    const parsed = JSON.parse(raw) as unknown;
    const result = schema.safeParse(parsed);

    if (result.success) {
      return result.data as T;
    }
  } catch {
    // Fall through to cleanup.
  }

  localStorage.removeItem(key);
  return fallback;
}

export function writeStorage<T>(key: string, value: T) {
  if (isRemoteEventKey(key)) { writeEventValue(key, value); return; }
  localStorage.setItem(key, JSON.stringify(value));
}

export function readRawStorage(key: string): string | null {
  if (isRemoteEventKey(key)) {
    const value = readEventValue(key);
    return value === undefined ? null : JSON.stringify(value);
  }
  return localStorage.getItem(key);
}

/** Cache-only normalization; does not add a remote write to an active transaction. */
export function cacheStorage<T>(key: string, value: T) {
  if (isRemoteEventKey(key)) { writeEventValue(key, value, false); return; }
  localStorage.setItem(key, JSON.stringify(value));
}
