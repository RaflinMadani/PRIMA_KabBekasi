import { Construction } from 'lucide-react';
import type { NavItem } from '../config/navigation';

/** Penanda jujur untuk modul pilar yang belum diimplementasikan (tanpa data palsu). */
export default function ModulePlaceholderPage({ item }: { item: NavItem }) {
  const Icon = item.icon;
  return (
    <div className="mx-auto max-w-3xl rounded-xl border border-dashed border-line-strong bg-surface p-10 text-center">
      <Icon className="mx-auto h-10 w-10 text-brand" aria-hidden="true" />
      <h1 className="mt-4 font-display text-lg font-bold text-ink">{item.label}</h1>
      <p className="mx-auto mt-2 max-w-xl text-sm text-ink-muted">{item.description}</p>
      <p className="mt-6 inline-flex items-center gap-2 rounded-md bg-status-warn-bg px-3 py-1.5 text-xs font-semibold text-status-warn ring-1 ring-inset ring-status-warn-border">
        <Construction className="h-4 w-4 shrink-0" aria-hidden="true" />
        Modul ini dibangun pada tahap berikutnya
      </p>
    </div>
  );
}
