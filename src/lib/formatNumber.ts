/** Número con coma decimal, como se escribe en la app: 89,9 en lugar de 89.9. */
export function formatDecimal(value: number): string {
  return value.toLocaleString("es-ES", { maximumFractionDigits: 2 });
}
