import { QueryClient } from '@tanstack/react-query';

// One shared cache for everything fetched from the API.
// - data is "fresh" for 10s, so moving between pages does not refetch what we just loaded
// - it refetches when the tab regains focus, and key screens also poll (see lib/queries.js)
export const queryClient = new QueryClient({
  defaultOptions: {
    queries: { staleTime: 10_000, refetchOnWindowFocus: true, retry: 1, refetchOnReconnect: true },
  },
});
