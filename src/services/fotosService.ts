import { z } from "zod";
import type { GuestPhoto } from "../domain/photo";
import { supabaseConfig } from "./supabaseConfig";
import { uploadEventAsset, readEventAsset } from "./eventAssetsService";
import { cacheStorage, readStorageWithSchema, writeStorage } from "../lib/storage";
import { scopedStorageKey } from "./eventScopeService";

const GUEST_PHOTOS_KEY = "wedding.fotos.invitados";


function normalizePhoto(raw: Partial<GuestPhoto>, index: number): GuestPhoto | null {
  if (!raw.dataUrl?.trim() && !raw.assetId) return null;

  return {
    id: raw.id?.trim() || `guest-photo-${index + 1}`,
    name: raw.name?.trim() || `Foto ${index + 1}`,
    type: raw.type?.trim() || "image/jpeg",
    size: typeof raw.size === "number" ? Math.max(raw.size, 0) : 0,
    dataUrl: raw.dataUrl?.trim() ?? "",
    ...(raw.assetId ? { assetId: raw.assetId } : {}),
    uploadedByName: raw.uploadedByName?.trim() || "Invitado",
    ...(raw.uploadedByToken?.trim() ? { uploadedByToken: raw.uploadedByToken.trim() } : {}),
    createdAt: raw.createdAt ?? Date.now(),
  };
}

function readLocalPhotos(): GuestPhoto[] {
  const raw = readStorageWithSchema<unknown[]>(
    scopedStorageKey(GUEST_PHOTOS_KEY),
    z.array(z.unknown()),
    []
  );

  const normalized = raw
    .map((item, index) => normalizePhoto((item ?? {}) as Partial<GuestPhoto>, index))
    .filter((item): item is GuestPhoto => item !== null)
    .sort((a, b) => b.createdAt - a.createdAt);

  cacheStorage(scopedStorageKey(GUEST_PHOTOS_KEY), normalized);
  return normalized;
}

export async function obtenerFotosInvitados(): Promise<GuestPhoto[]> {
  return Promise.all(readLocalPhotos().map(async (photo) => photo.assetId ? { ...photo, dataUrl: await readEventAsset(photo.assetId) } : photo));
}

export async function guardarFotoInvitado(photo: GuestPhoto): Promise<boolean> {
  const current = readLocalPhotos();
  const normalized = normalizePhoto(photo, current.length);
  if (!normalized) return false;

  if (supabaseConfig.enabled) {
    normalized.assetId = await uploadEventAsset("photo", normalized.name, normalized.type, normalized.dataUrl);
    normalized.dataUrl = "";
  }
  writeStorage(scopedStorageKey(GUEST_PHOTOS_KEY), [normalized, ...current]);
    return true;
}

export async function borrarFotoInvitado(photoId: string): Promise<boolean> {
  const current = readLocalPhotos();
  const next = current.filter((photo) => photo.id !== photoId);

  writeStorage(scopedStorageKey(GUEST_PHOTOS_KEY), next);
    return true;
}
