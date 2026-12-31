import type { HygieneIssueFilter } from '../features/hygiene/types';
import type { ServiceListQuery } from '../features/services/types';
import type { SimilarityPairFilter } from '../features/similarity/types';
import type { TicketListQuery } from '../features/tickets/types';
import type { UserListQuery } from '../features/users/types';

export const queryKeys = {
  health: {
    all: ['health'] as const,
  },
  dashboard: {
    all: ['dashboard'] as const,
    summary: () => ['dashboard', 'summary'] as const,
  },
  monitoring: {
    all: ['monitoring'] as const,
    batchStatus: () => ['monitoring', 'batch-status'] as const,
    serviceHealthChecks: (serviceId: number, params: { page?: number; per_page?: number } = {}) =>
      ['monitoring', 'service-health-checks', serviceId, params] as const,
  },
  services: {
    all: ['services'] as const,
    lists: () => ['services', 'list'] as const,
    list: (query: ServiceListQuery) => ['services', 'list', query] as const,
    opds: () => ['services', 'opds'] as const,
    details: () => ['services', 'detail'] as const,
    detail: (id: number) => ['services', 'detail', id] as const,
  },
  hygiene: {
    all: ['hygiene'] as const,
    summary: () => ['hygiene', 'summary'] as const,
    issues: (filter: HygieneIssueFilter) => ['hygiene', 'issues', filter] as const,
  },
  similarity: {
    all: ['similarity'] as const,
    pairs: (filter: SimilarityPairFilter) => ['similarity', 'pairs', filter] as const,
    runStatus: () => ['similarity', 'run-status'] as const,
  },
  tickets: {
    all: ['tickets'] as const,
    lists: () => ['tickets', 'list'] as const,
    list: (query: TicketListQuery) => ['tickets', 'list', query] as const,
    details: () => ['tickets', 'detail'] as const,
    detail: (id: number) => ['tickets', 'detail', id] as const,
    assignees: () => ['tickets', 'assignees'] as const,
  },
  users: {
    all: ['users'] as const,
    lists: () => ['users', 'list'] as const,
    list: (query: UserListQuery) => ['users', 'list', query] as const,
  },
} as const;
