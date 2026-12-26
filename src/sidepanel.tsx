import "@fontsource-variable/geist"
import "./style.css"

import { QueryClientProvider } from "@tanstack/react-query"

import { SidePanelApp } from "@/components/panel/sidepanel-app"
import { TooltipProvider } from "@/components/ui/tooltip"
import { queryClient } from "@/hooks/utils/queryClient"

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
