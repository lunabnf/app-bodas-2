import { z } from "zod";
import { logItemSchema } from "../domain/schemas";
import { createId } from "../lib/id";
import { readStorageWithSchema, writeStorage } from "../lib/storage";
import { scopedStorageKey } from "./eventScopeService";

export type LogItem = {
  id: string;
  user: string;
  action: string;
  timestamp: number;
};

const LOGS_KEY = "wedding.logs";
const logsSchema = z.array(logItemSchema);

// Registrar una acción
export async function addLog(user: string, action: string) {
  const newLog: LogItem = {
    id: createId(),
    user,
    action,
    timestamp: Date.now(),
  };

  const scopedKey = scopedStorageKey(LOGS_KEY);
    const logs = readStorageWithSchema<LogItem[]>(scopedKey, logsSchema, []);
    logs.push(newLog);
    writeStorage(scopedKey, logs);
    return true;
}

// Obtener logs
export async function obtenerLogs() {
  return readStorageWithSchema<LogItem[]>(scopedStorageKey(LOGS_KEY), logsSchema, []);
}

// Limpiar todos los logs
export async function limpiarLogs() {
  writeStorage(scopedStorageKey(LOGS_KEY), []);
    return true;
}
