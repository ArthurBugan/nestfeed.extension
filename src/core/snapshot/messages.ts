import type { Snapshot, SnapshotError } from "./store"

/** Asks the background to (re)fetch the snapshot. */
export const SNAPSHOT_REFRESH_MESSAGE = "nestfeed:snapshot:refresh"

export interface SnapshotRefreshRequest {
  type: typeof SNAPSHOT_REFRESH_MESSAGE
  /** Fetch even if the stored snapshot is still fresh (after a mutation, "retry"…). */
  force?: boolean
}

export type SnapshotRefreshResponse =
  | { ok: true; snapshot: Snapshot }
  | { ok: false; error: SnapshotError }

export function isSnapshotRefreshRequest(message: unknown): message is SnapshotRefreshRequest {
  return (
    !!message &&
    typeof message === "object" &&
    (message as { type?: unknown }).type === SNAPSHOT_REFRESH_MESSAGE
  )
}
