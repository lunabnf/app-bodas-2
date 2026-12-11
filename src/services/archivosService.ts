import { z } from "zod";
import { readStorageWithSchema, writeStorage } from "../lib/storage";
import { scopedStorageKey } from "./eventScopeService";
import {
  fileDataUrl,
  readEventAsset,
  uploadEventAsset,
} from "./eventAssetsService";
import { supabaseConfig } from "./supabaseConfig";
const schema = z.object({
  id: z.string(),
  nombre: z.string(),
  tipo: z.string(),
  tamaño: z.number(),
  url: z.string(),
  carpeta: z.string(),
  fecha: z.string(),
  assetId: z.string().optional(),
});
export type Archivo = z.infer<typeof schema>;
const key = () => scopedStorageKey("wedding.archivos");
const read = () => readStorageWithSchema<Archivo[]>(key(), z.array(schema), []);
export async function obtenerArchivos(): Promise<Archivo[]> {
  return Promise.all(
    read().map(async (file) =>
      file.assetId
        ? { ...file, url: await readEventAsset(file.assetId) }
        : file,
    ),
  );
}
export async function guardarArchivo(file: File, carpeta: string) {
  const dataUrl = await fileDataUrl(file);
  const record: Archivo = {
    id: crypto.randomUUID(),
    nombre: file.name,
    tipo: file.type,
    tamaño: file.size,
    url: dataUrl,
    carpeta,
    fecha: new Date().toLocaleDateString(),
  };
  if (supabaseConfig.enabled) {
    record.assetId = await uploadEventAsset(
      "file",
      file.name,
      file.type,
      dataUrl,
    );
    record.url = "";
  }
  writeStorage(key(), [...read(), record]);
}
export function eliminarArchivo(id: string) {
  writeStorage(
    key(),
    read().filter((file) => file.id !== id),
  );
}
