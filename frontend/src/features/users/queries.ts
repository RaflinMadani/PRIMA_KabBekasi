import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import {
  createUser,
  fetchUsers,
  resetUserPassword,
  updateUser,
  updateUserStatus,
} from './api';
import type {
  CreateUserPayload,
  ResetPasswordPayload,
  UpdateUserPayload,
  UpdateUserStatusPayload,
  UserListQuery,
} from './types';

function invalidateUserDomains(queryClient: QueryClient) {
  void queryClient.invalidateQueries({ queryKey: queryKeys.users.all });
  void queryClient.invalidateQueries({ queryKey: queryKeys.tickets.assignees() });
}

export function useUsersQuery(query: UserListQuery = {}, enabled = true) {
  return useQuery({
    queryKey: queryKeys.users.list(query),
    queryFn: ({ signal }) => fetchUsers(query, signal),
    placeholderData: keepPreviousData,
    enabled,
  });
}

export function useCreateUserMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateUserPayload) => createUser(payload),
    onSuccess: () => {
      invalidateUserDomains(queryClient);
    },
  });
}

export function useUpdateUserMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: UpdateUserPayload }) =>
      updateUser(id, payload),
    onSuccess: () => {
      invalidateUserDomains(queryClient);
    },
  });
}

export function useUpdateUserStatusMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: UpdateUserStatusPayload }) =>
      updateUserStatus(id, payload),
    onSuccess: () => {
      invalidateUserDomains(queryClient);
    },
  });
}

export function useResetUserPasswordMutation() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: ResetPasswordPayload }) =>
      resetUserPassword(id, payload),
    onSuccess: () => {
      invalidateUserDomains(queryClient);
    },
  });
}
