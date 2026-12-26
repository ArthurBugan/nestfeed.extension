import "@fontsource-variable/geist"
import "./style.css"

import { QueryClientProvider } from "@tanstack/react-query"

import { SidePanelApp } from "@/components/panel/sidepanel-app"
import { TooltipProvider } from "@/components/ui/tooltip"
import { installSnapshotSync } from "@/core/snapshot/query-sync"
import { queryClient } from "@/hooks/utils/queryClient"

// Same user + groups snapshot as the content scripts (see src/core/snapshot).
installSnapshotSync(queryClient)

function SidePanel() {
  return (
    <QueryClientProvider client={queryClient}>
      <TooltipProvider delayDuration={400}>
        <SidePanelApp />
      </TooltipProvider>
    </QueryClientProvider>
  )
}

export default SidePanel
