import { useQueryClient } from "@tanstack/react-query"

import { writeSignedOutSnapshot } from "@/core/snapshot/store"
import { apiClient } from "@/hooks/api/api-client"
import { useLogoutMutation } from "@/hooks/mutations/useUserMutations"

/** Ends the session on the API and clears every cached, user-scoped query. */
export function useSignOut() {
  const queryClient = useQueryClient()

  return useLogoutMutation(() => {
    apiClient.removeAuthToken()
    try {
      localStorage.removeItem("authToken")
    } catch {
      // storage can be unavailable (e.g. private mode); nothing to clear then
    }
    // Every tab's content scripts switch to signed-out through storage sync.
    void writeSignedOutSnapshot()
    queryClient.setQueryData(["user"], null)
    queryClient.removeQueries({
      predicate: (query) => query.queryKey[0] !== "user"
    })
  })
}
