import type { AuthUser } from '../auth/types';
import type { TicketCategory, TicketItem, TicketStatus } from './types';

export const ALL_TICKET_CATEGORIES: readonly TicketCategory[] = [
  'downtime',
  'ssl',
  'content_anomaly',
  'data_hygiene',
  'rationalization',
  'other',
];

/** Kategori keamanan yang dapat dibuat Tim CSIRT tanpa eskalasi CSIRT eksplisit (sinkron dengan ticket_service.go). */
export const CSIRT_SECURITY_CATEGORIES: readonly TicketCategory[] = [
  'content_anomaly',
  'ssl',
  'downtime',
];

export function isSameOPD(userOPD: string | null | undefined, targetOPD: string | null | undefined): boolean {
  if (!userOPD || !targetOPD) return false;
  return userOPD.trim().toLowerCase() === targetOPD.trim().toLowerCase();
}

export function isCSIRTSecurityCategory(category: TicketCategory): boolean {
  return CSIRT_SECURITY_CATEGORIES.includes(category);
}

/** Sinkron dengan isCSIRTManaged() di backend/internal/service/ticket_service.go. */
export function isCSIRTManagedTicket(
  ticket: Pick<TicketItem, 'escalated_csirt' | 'escalation_target' | 'category'>,
): boolean {
  return (
    ticket.escalated_csirt ||
    ticket.escalation_target === 'bekasikab_csirt' ||
    ticket.category === 'content_anomaly'
  );
}

/** Sinkron dengan CanTransitionStatus() di backend/internal/service/ticket_service.go. */
export function canTransitionTicketStatus(from: TicketStatus, to: TicketStatus): boolean {
  switch (from) {
    case 'open':
      return to === 'in_progress';
    case 'in_progress':
      return to === 'resolved';
    case 'resolved':
      return to === 'closed';
    default:
      return false;
  }
}

/** Sinkron dengan aturan PUT /api/v1/services/{id} (admin_kominfo atau operator_opd milik OPD terkait; tim_csirt dilarang). */
export function canEditServiceByRole(user: AuthUser | null, serviceOPD: string): boolean {
  if (!user) return false;
  if (user.role === 'admin_kominfo') return true;
  if (user.role === 'operator_opd') return isSameOPD(user.opd_name, serviceOPD);
  return false;
}

/** Sinkron dengan aturan POST /api/v1/tickets di backend/internal/service/ticket_service.go. */
export function canCreateTicket(
  user: AuthUser | null,
  opts?: { opdName?: string; category?: TicketCategory; escalateCSIRT?: boolean },
): boolean {
  if (!user) return false;
  if (user.role === 'admin_kominfo') return true;

  if (user.role === 'operator_opd') {
    if (opts?.escalateCSIRT) return false;
    if (opts?.opdName !== undefined && !isSameOPD(user.opd_name, opts.opdName)) return false;
    return true;
  }

  if (user.role === 'tim_csirt') {
    if (!opts?.category) return true;
    return isCSIRTSecurityCategory(opts.category) || Boolean(opts.escalateCSIRT);
  }

  return false;
}

export function canEscalateTicketOnCreate(user: AuthUser | null): boolean {
  return user?.role === 'admin_kominfo' || user?.role === 'tim_csirt';
}

export function canAssignTicketOnCreate(user: AuthUser | null): boolean {
  return user?.role === 'admin_kominfo' || user?.role === 'tim_csirt';
}

export function getAvailableTicketCategories(
  user: AuthUser | null,
  escalateCSIRT: boolean,
): readonly TicketCategory[] {
  if (user?.role === 'tim_csirt' && !escalateCSIRT) {
    return CSIRT_SECURITY_CATEGORIES;
  }
  return ALL_TICKET_CATEGORIES;
}

/**
 * Menyelaraskan kategori tiket saat tim_csirt melepas centang eskalasi CSIRT
 * agar tidak terjebak mengirim kategori non-keamanan (HTTP 403).
 */
export function resolveCategoryForEscalationChange(
  user: AuthUser | null,
  currentCategory: TicketCategory,
  nextEscalateCSIRT: boolean,
): TicketCategory {
  if (user?.role === 'tim_csirt' && !nextEscalateCSIRT && !isCSIRTSecurityCategory(currentCategory)) {
    return 'content_anomaly';
  }
  return currentCategory;
}

export interface TicketActionPermissions {
  canView: boolean;
  canAct: boolean;
  canStartProgress: boolean;
  canResolve: boolean;
  canClose: boolean;
  canEscalateCSIRT: boolean;
  canEditPriority: boolean;
  canAssign: boolean;
  canComment: boolean;
  isClosed: boolean;
  isCSIRTManaged: boolean;
}

/** Menghitung seluruh matriks izin eksekusi tiket 1:1 dengan TicketService (UpdateStatus & AddComment). */
export function getTicketPermissions(
  user: AuthUser | null,
  ticket: Pick<TicketItem, 'status' | 'opd_name' | 'escalated_csirt' | 'escalation_target' | 'category'>,
): TicketActionPermissions {
  const isClosed = ticket.status === 'closed';
  const csirtManaged = isCSIRTManagedTicket(ticket);

  if (!user) {
    return {
      canView: false,
      canAct: false,
      canStartProgress: false,
      canResolve: false,
      canClose: false,
      canEscalateCSIRT: false,
      canEditPriority: false,
      canAssign: false,
      canComment: false,
      isClosed,
      isCSIRTManaged: csirtManaged,
    };
  }

  const isAdmin = user.role === 'admin_kominfo';
  const isCSIRT = user.role === 'tim_csirt';
  const isOperator = user.role === 'operator_opd';
  const ownOPD = isOperator && isSameOPD(user.opd_name, ticket.opd_name);

  const canView = isAdmin || isCSIRT || ownOPD;
  const canAct = isAdmin || (isCSIRT && csirtManaged) || ownOPD;
  const canManageMeta = (isAdmin || (isCSIRT && csirtManaged)) && !isClosed;
  const canClose = (isAdmin || (isCSIRT && csirtManaged)) && !isClosed;

  return {
    canView,
    canAct,
    canStartProgress: canAct && canTransitionTicketStatus(ticket.status, 'in_progress'),
    canResolve: canAct && canTransitionTicketStatus(ticket.status, 'resolved'),
    canClose: canClose && canTransitionTicketStatus(ticket.status, 'closed'),
    canEscalateCSIRT:
      (isAdmin || (isCSIRT && csirtManaged)) &&
      !ticket.escalated_csirt &&
      (ticket.status === 'open' || ticket.status === 'in_progress'),
    canEditPriority: canManageMeta,
    canAssign: canManageMeta,
    canComment: canAct && !isClosed,
    isClosed,
    isCSIRTManaged: csirtManaged,
  };
}
