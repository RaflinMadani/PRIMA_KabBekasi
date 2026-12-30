import { KeyRound, Pencil, Power, ShieldCheck } from 'lucide-react';
import { formatDateTimeWIB } from '../../../lib/format-date';
import { ROLE_LABELS, type UserRole } from '../../auth/types';
import { AUTH_PROVIDER_LABELS, type UserRecord } from '../types';

interface UsersTableProps {
  users: UserRecord[];
  currentUserId: number;
  activeAdminCount: number;
  isUpdatingStatus: boolean;
  onEdit: (user: UserRecord) => void;
  onToggleStatus: (user: UserRecord) => void;
  onResetPassword: (user: UserRecord) => void;
}

const ROLE_BADGE_STYLE: Record<UserRole, string> = {
  admin_kominfo: 'border-brand-border bg-brand-soft text-brand-ink',
  tim_csirt: 'border-status-warn-border bg-status-warn-bg text-status-warn',
  operator_opd: 'border-line bg-surface-subtle text-ink',
};

export default function UsersTable({
  users,
  currentUserId,
  activeAdminCount,
  isUpdatingStatus,
  onEdit,
  onToggleStatus,
  onResetPassword,
}: UsersTableProps) {
  return (
    <div className="overflow-hidden rounded-xl border border-line bg-surface">
      <div className="overflow-x-auto">
        <table className="w-full min-w-[820px] border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-line bg-surface-subtle text-xs font-semibold uppercase tracking-wide text-ink-muted">
              <th scope="col" className="px-4 py-3">Pengguna</th>
              <th scope="col" className="px-4 py-3">Peran &amp; OPD</th>
              <th scope="col" className="px-4 py-3">Autentikasi</th>
              <th scope="col" className="px-4 py-3">Status</th>
              <th scope="col" className="px-4 py-3">Login Terakhir</th>
              <th scope="col" className="px-4 py-3 text-center">Aksi</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-line">
            {users.map((item) => {
              const isSelf = item.id === currentUserId;
              const isLastActiveAdmin =
                item.role === 'admin_kominfo' && item.is_active && activeAdminCount <= 1;
              const disableStatusToggle = isUpdatingStatus || (item.is_active && (isSelf || isLastActiveAdmin));
              const toggleTitle = isSelf
                ? 'Tidak dapat menonaktifkan akun Anda sendiri'
                : isLastActiveAdmin
                  ? 'Tidak dapat menonaktifkan admin aktif terakhir'
                  : item.is_active
                    ? 'Nonaktifkan akun'
                    : 'Aktifkan kembali akun';

              return (
                <tr key={item.id} className="transition-colors hover:bg-surface-subtle/50">
                  <td className="px-4 py-3.5 align-top">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-ink">{item.full_name}</span>
                      {isSelf && (
                        <span className="inline-flex items-center gap-1 rounded border border-brand-border bg-brand-soft px-1.5 py-0.5 text-[11px] font-medium text-brand-ink">
                          <ShieldCheck className="h-3 w-3" aria-hidden="true" />
                          <span>Anda</span>
                        </span>
                      )}
                    </div>
                    <div className="mt-0.5 font-mono text-xs text-ink-muted">@{item.username}</div>
                    {item.email && (
                      <div className="mt-0.5 text-xs text-ink-muted">{item.email}</div>
                    )}
                  </td>

                  <td className="px-4 py-3.5 align-top">
                    <span
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-xs font-medium ${ROLE_BADGE_STYLE[item.role]}`}
                    >
                      {ROLE_LABELS[item.role]}
                    </span>
                    <div className="mt-1 text-xs text-ink-muted">
                      {item.opd_name || 'Lintas OPD / Diskominfosantik'}
                    </div>
                  </td>

                  <td className="px-4 py-3.5 align-top">
                    <span className="inline-flex items-center rounded-md border border-line bg-surface-elevated px-2 py-0.5 text-xs font-medium text-ink">
                      {AUTH_PROVIDER_LABELS[item.auth_provider]}
                    </span>
                    {item.auth_provider === 'sso' && item.external_subject_id && (
                      <div
                        className="mt-1 max-w-[160px] truncate font-mono text-[11px] text-ink-muted"
                        title={item.external_subject_id}
                      >
                        sub: {item.external_subject_id}
                      </div>
                    )}
                  </td>

                  <td className="px-4 py-3.5 align-top">
                    {item.is_active ? (
                      <span className="inline-flex items-center rounded-md border border-status-up-border bg-status-up-bg px-2 py-0.5 text-xs font-semibold text-status-up">
                        Aktif
                      </span>
                    ) : (
                      <span className="inline-flex items-center rounded-md border border-status-down-border bg-status-down-bg px-2 py-0.5 text-xs font-semibold text-status-down">
                        Nonaktif
                      </span>
                    )}
                  </td>

                  <td className="px-4 py-3.5 align-top font-mono text-xs text-ink-muted">
                    {item.last_login_at ? `${formatDateTimeWIB(item.last_login_at)} WIB` : 'Belum pernah'}
                  </td>

                  <td className="px-4 py-3.5 align-top">
                    <div className="flex flex-wrap items-center justify-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onEdit(item)}
                        className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-surface-elevated px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle"
                      >
                        <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>Edit</span>
                      </button>

                      {item.auth_provider === 'local' && (
                        <button
                          type="button"
                          onClick={() => onResetPassword(item)}
                          className="inline-flex min-h-9 items-center gap-1 rounded-lg border border-line bg-surface-elevated px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-surface-subtle"
                        >
                          <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Reset Sandi</span>
                        </button>
                      )}

                      <button
                        type="button"
                        disabled={disableStatusToggle}
                        title={toggleTitle}
                        onClick={() => onToggleStatus(item)}
                        className={[
                          'inline-flex min-h-9 items-center gap-1 rounded-lg border px-2.5 py-1.5 text-xs font-medium transition-colors disabled:opacity-45',
                          item.is_active
                            ? 'border-status-down-border bg-status-down-bg text-status-down hover:bg-status-down-border/30'
                            : 'border-status-up-border bg-status-up-bg text-status-up hover:bg-status-up-border/30',
                        ].join(' ')}
                      >
                        <Power className="h-3.5 w-3.5" aria-hidden="true" />
                        <span>{item.is_active ? 'Nonaktifkan' : 'Aktifkan'}</span>
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
