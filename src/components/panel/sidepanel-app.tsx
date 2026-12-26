import { WifiOff } from "lucide-react"
import { Toaster } from "sonner"

import { Button } from "@/components/ui/button"
import type { ApiError } from "@/hooks/api/api-client"
import { useUser } from "@/hooks/useQuery/useUser"

import { EmptyState } from "./empty-state"
import { GroupsView } from "./groups-view"
import { useColorScheme } from "./hooks/use-color-scheme"
import { LoginView } from "./login-view"
import { PanelHeader } from "./panel-header"
import { PanelSkeleton } from "./skeletons"
import { t } from "@/lib/i18n"

function isNetworkError(error: unknown) {
  return (
    !!error && typeof error === "object" && (error as ApiError).status === 0
  )
}

/**
 * Root of the side panel (Chrome side panel, Firefox sidebar, Safari popup):
 * checks the session and shows either the sign-in screen or the groups view.
 */
export function SidePanelApp() {
  const scheme = useColorScheme()
  const { userData, loading, error, refetch } = useUser()

  if (loading) return <PanelSkeleton />

  if (!userData?.email) {
    if (isNetworkError(error)) {
      return (
        <main className="flex min-h-screen items-center justify-center">
          <EmptyState
            icon={WifiOff}
            title={t("panelCantReach")}
            description={t("panelCantReachDescription")}
            action={
              <Button size="sm" variant="outline" onClick={() => refetch()}>
                {t("commonTryAgain")}
              </Button>
            }
          />
        </main>
      )
    }
    return <LoginView onRecheck={refetch} />
  }

  return (
    <div className="flex h-screen flex-col overflow-hidden">
      <PanelHeader user={userData} />
      <GroupsView />
      {/* Mounted only when signed in: the API client toasts on 401s, which
          is expected noise while signed out. */}
      <Toaster
        theme={scheme}
        position="bottom-center"
        offset={12}
        toastOptions={{
          className:
            "rounded-lg! border! border-border! bg-popover! text-popover-foreground! shadow-lg! font-sans!",
          descriptionClassName: "text-muted-foreground!"
        }}
      />
    </div>
  )
}
