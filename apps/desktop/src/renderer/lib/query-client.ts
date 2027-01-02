import { QueryClient } from '@tanstack/react-query';

export const desktopQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15_000,
      retry: 1,
      refetchOnWindowFocus: false,
    },
    mutations: {
      retry: 0,
    },
  },
});

export const QUERY_KEYS = {
  session: ['session'] as const,
  dashboardStats: ['dashboard-stats'] as const,
  patients: (keyword?: string) => ['patients', keyword ?? ''] as const,
  visits: (patientId: string) => ['visits', patientId] as const,
  assessment: (assessmentId: string) => ['assessment', assessmentId] as const,
  searchAssessments: (filterKey: string) => ['search-assessments', filterKey] as const,
  syncStatus: ['sync-status'] as const,
  conflicts: ['sync-conflicts'] as const,
  displays: ['displays'] as const,
  asrStatus: ['asr-status'] as const,
};
