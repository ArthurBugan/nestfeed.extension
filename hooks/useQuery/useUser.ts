import { useQuery } from "@tanstack/react-query"
import { apiClient } from "@/hooks/api/api-client"

import { userQueryFn } from "@/core/snapshot/query-sync"

export interface User {
  id: string
  email: string
  name: string
}

export const useUser = () => {
  const {
    data: userData,
    isLoading: loading,
    error,
    refetch
  } = useQuery({
    queryKey: ["user"],
    // From the shared background snapshot when the client is synced
    // (`null` = signed out), otherwise straight from the API.
    queryFn: (context) => userQueryFn(context, () => apiClient.get<User>("/me")),
    retry: false,
    staleTime: Infinity
  })

  return { userData, loading, error, refetch }
}
