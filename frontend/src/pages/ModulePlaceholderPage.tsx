import { Construction } from 'lucide-react';
import type { NavItem } from '../config/navigation';

/** Penanda jujur untuk modul pilar yang belum diimplementasikan (tanpa data palsu). */
export default function ModulePlaceholderPage({ item }: { item: NavItem }) {
  const Icon = item.icon;
  return (
    <div className="mx-auto max-w-3xl rounded-xl border border-dashed border-slate-300 bg-white p-10 text-center">
      <Icon className="mx-auto h-10 w-10 text-sky-600" aria-hidden="true" />
      <h2 className="mt-4 text-lg font-semibold text-slate-900">{item.label}</h2>
      <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600">{item.description}</p>
      <p className="mt-6 inline-flex items-center gap-2 rounded-full bg-amber-50 px-3 py-1 text-xs font-medium text-amber-700 ring-1 ring-amber-200">
        <Construction className="h-4 w-4" aria-hidden="true" />
        Modul ini dibangun pada tahap berikutnya
      </p>
    </div>
  );
}
