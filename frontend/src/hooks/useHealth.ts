import { useQuery } from '@tanstack/react-query';
import { healthApi } from '@/lib/api';

export function useBackendHealth() {
  return useQuery({
    queryKey: ['health'],
    queryFn: ({ signal }) => healthApi.get(signal),
    retry: 1,
    refetchInterval: 30_000,
    staleTime: 15_000,
  });
}
