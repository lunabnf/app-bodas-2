import type { ReactNode } from "react";

/** Etiqueta visible asociada al campo que contiene. */
export default function FormField({ label, className = "", children }: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={`block space-y-1 ${className}`.trim()}>
      <span className="block text-sm text-[var(--app-muted)]">{label}</span>
      {children}
    </label>
  );
}
