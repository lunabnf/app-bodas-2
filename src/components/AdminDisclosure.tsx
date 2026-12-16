import type { ReactNode } from "react";

export default function AdminDisclosure({ title, hint, children, open, onOpenChange }: {
  title: string;
  hint?: string;
  children: ReactNode;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
}) {
  return (
    <details className="app-panel admin-disclosure" open={open}
      onToggle={onOpenChange ? (event) => onOpenChange(event.currentTarget.open) : undefined}>
      <summary className="flex cursor-pointer items-center justify-between gap-2 px-3 py-2">
        <span className="min-w-0">
          <span className="block text-sm font-semibold">{title}</span>
          {hint && <span className="mt-0.5 block text-xs text-[var(--app-muted)]">{hint}</span>}
        </span>
        <span className="admin-disclosure-arrow shrink-0" aria-hidden="true">⌄</span>
      </summary>
      <div className="space-y-4 border-t border-[var(--app-line)] p-4">{children}</div>
    </details>
  );
}
