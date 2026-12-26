import { setupToolbarAction } from "@/lib/browser-compat"

import { registerSnapshotHandler } from "./snapshot"

export {}

// Owns the user + groups snapshot shared by content scripts and the panel.
registerSnapshotHandler()

// Chrome side panel / Firefox sidebar / Safari popup: see browser-compat.
setupToolbarAction()
