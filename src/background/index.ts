import { setupToolbarAction } from "@/lib/browser-compat"

import { setupCommandPalette } from "./command-palette"
import { registerIconHandler } from "./icons"
import { registerSnapshotHandler } from "./snapshot"

export {}

// Owns the user + groups snapshot shared by content scripts and the panel.
registerSnapshotHandler()

// Group icons for content scripts (YouTube's CSP blocks third-party images).
registerIconHandler()

// Chrome side panel / Firefox sidebar / Safari popup: see browser-compat.
setupToolbarAction()

// Command palette shortcut (Alt+G, rebindable) → active tab.
setupCommandPalette()
