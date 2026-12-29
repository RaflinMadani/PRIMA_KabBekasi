import { keepPreviousData, useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import { queryKeys } from '../../lib/query-keys';
import {
  archiveService,
  createService,
  fetchServiceById,
  fetchServiceOPDs,
  fetchServices,
  importServicesCSV,
  updateService,
} from './api';
import type { ServiceListQuery, ServicePayload } from './types';

function invalidateServiceDomains(queryClient: QueryClient) {
  return Promise.all([
    queryClient.invalidateQueries({ queryKey: queryKeys.services.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.dashboard.all }),
    queryClient.invalidateQueries({ queryKey: queryKeys.hygiene.all }),
  ]);
}

export function useServicesQuery(query: ServiceListQuery, enabled = true) {
  return useQuery({
    queryKey: queryKeys.services.list(query),
    queryFn: ({ signal }) => fetchServices(query, signal),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useServiceOPDsQuery() {
  return useQuery({
    queryKey: queryKeys.services.opds(),
    queryFn: ({ signal }) => fetchServiceOPDs(signal).then((res) => res.data),
    staleTime: 5 * 60_000,
  });
}

export function useServiceDetailQuery(id: number) {
  return useQuery({
    queryKey: queryKeys.services.detail(id),
    queryFn: ({ signal }) => fetchServiceById(id, signal).then((res) => res.data),
    enabled: Number.isInteger(id) && id > 0,
  });
}

export function useCreateServiceMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (payload: ServicePayload) => createService(payload),
    onSuccess: () => {
      void invalidateServiceDomains(queryClient);
    },
  });
}

export function useUpdateServiceMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, payload }: { id: number; payload: ServicePayload }) => updateService(id, payload),
    onSuccess: () => {
      void invalidateServiceDomains(queryClient);
    },
  });
}

export function useArchiveServiceMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => archiveService(id),
    onSuccess: () => {
      void invalidateServiceDomains(queryClient);
    },
  });
}

export function useImportServicesCSVMutation() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (file: File) => importServicesCSV(file),
    onSuccess: () => {
      void invalidateServiceDomains(queryClient);
    },
  });
}
