import type { ReactNode } from "react";

export default function AdminDisclosure({ title, hint, children }: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <details className="app-panel admin-disclosure">
      <summary className="flex cursor-pointer items-center justify-between gap-3 p-4">
        <span className="min-w-0">
          <span className="block font-semibold">{title}</span>
          {hint && <span className="mt-1 block text-sm text-[var(--app-muted)]">{hint}</span>}
        </span>
        <span className="admin-disclosure-arrow shrink-0" aria-hidden="true">⌄</span>
      </summary>
      <div className="space-y-4 border-t border-[var(--app-line)] p-4">{children}</div>
    </details>
  );
}
