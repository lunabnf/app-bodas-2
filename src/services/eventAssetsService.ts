import { supabaseConfig } from "./supabaseConfig";
import { getEventScope } from "./eventScopeService";
import {
  assertPersistenceScope,
  onPersistenceRollback,
} from "./eventPersistenceService";

export function fileDataUrl(file: File): Promise<string> {
  const scope = getEventScope();
  if (file.size > 8 * 1024 * 1024)
    return Promise.reject(new Error("El archivo supera el máximo de 8 MB."));
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("No se pudo leer el archivo."));
    reader.onload = () => {
      try {
        if (getEventScope() !== scope)
          throw new Error("La boda o el acceso han cambiado. Se ha cancelado la lectura del archivo.");
        resolve(String(reader.result));
      } catch (error) { reject(error); }
    };
    reader.readAsDataURL(file);
  });
}
export async function uploadEventAsset(
  kind: "photo" | "file",
  name: string,
  mime: string,
  dataUrl: string,
) {
  const scope = assertPersistenceScope();
  const base64 = dataUrl.split(",")[1];
  if (!base64 || base64.length > 11184812)
    throw new Error("Archivo inválido o mayor de 8 MB.");
  const { data, error } = await supabaseConfig.client!.rpc(
    "put_wedding_asset",
    {
      p_wedding_id: scope.eventId,
      p_kind: kind,
      p_name: name,
      p_mime: mime || "application/octet-stream",
      p_base64: base64,
      p_token: scope.token,
    },
  );
  if (error || typeof data !== "string")
    throw new Error(error?.message ?? "No se pudo subir el archivo.");
  onPersistenceRollback(async () => {
    await supabaseConfig.client!.rpc("delete_unused_wedding_asset", {
      p_wedding_id: scope.eventId,
      p_id: data,
      p_token: scope.token,
    });
  });
  return data;
}
export async function readEventAsset(id: string) {
  const scope = getEventScope();
  const { data, error } = await supabaseConfig.client!.rpc(
    "get_wedding_asset",
    { p_wedding_id: scope.eventId, p_id: id, p_token: scope.token },
  );
  if (getEventScope() !== scope)
    throw new Error("La boda o el acceso han cambiado. Se ha descartado la descarga.");
  if (error || typeof data !== "string")
    throw new Error(error?.message ?? "No se pudo descargar el archivo.");
  return data;
}
