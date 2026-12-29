import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import {
  addTicketComment,
  createTicket,
  fetchTicketAssignees,
  fetchTicketById,
  fetchTickets,
  updateTicketStatus,
} from './api';
import type {
  CreateTicketPayload,
  TicketCommentPayload,
  TicketListQuery,
  UpdateTicketStatusPayload,
} from './types';

export function useTicketsQuery(query: TicketListQuery = {}, enabled = true) {
  return useQuery({
    queryKey: queryKeys.tickets.list(query),
    queryFn: ({ signal }) => fetchTickets(query, signal),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useTicketDetailQuery(id: number) {
  return useQuery({
    queryKey: queryKeys.tickets.detail(id),
    queryFn: ({ signal }) => fetchTicketById(id, signal).then((res) => res.data),
    enabled: Number.isInteger(id) && id > 0,
  });
}

export function useTicketAssigneesQuery(enabled = true) {
  return useQuery({
    queryKey: queryKeys.tickets.assignees(),
    queryFn: ({ signal }) => fetchTicketAssignees(signal).then((res) => res.data),
    enabled,
    staleTime: 5 * 60_000,
  });
}

export function useCreateTicketMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: CreateTicketPayload) => createTicket(payload),
    onSuccess: () => {
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.tickets.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
        queryClient.invalidateQueries({ queryKey: queryKeys.hygiene.all }),
      ]);
    },
  });
}

export function useUpdateTicketStatusMutation(ticketId: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: UpdateTicketStatusPayload) => updateTicketStatus(ticketId, payload),
    onSuccess: (res) => {
      queryClient.setQueryData(queryKeys.tickets.detail(ticketId), res.data);
      void Promise.all([
        queryClient.invalidateQueries({ queryKey: queryKeys.tickets.lists() }),
        queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
      ]);
    },
  });
}

export function useAddTicketCommentMutation(ticketId: number) {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: TicketCommentPayload) => addTicketComment(ticketId, payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.tickets.detail(ticketId) });
    },
  });
}
