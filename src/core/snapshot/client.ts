/**
 * Content-script / extension-page side of the snapshot: asks the background
 * to refresh it. Calls made in the same tick are batched into one message.
 */
import {
  SNAPSHOT_REFRESH_MESSAGE,
  type SnapshotRefreshRequest,
  type SnapshotRefreshResponse
} from "./messages"
import type { Snapshot } from "./store"

/**
 * The background could not be reached (no receiver, orphaned content script
 * after an extension update, not running in an extension…). Callers fall back
 * to fetching directly.
 */
export class SnapshotTransportError extends Error {
  constructor(message: string) {
    super(message)
    this.name = "SnapshotTransportError"
  }
}

function sendMessage(message: SnapshotRefreshRequest): Promise<SnapshotRefreshResponse> {
  return new Promise((resolve, reject) => {
    let runtime: typeof chrome.runtime | undefined
    try {
      runtime = typeof chrome !== "undefined" ? chrome.runtime : undefined
    } catch {
      runtime = undefined
    }
    if (!runtime?.id || typeof runtime.sendMessage !== "function") {
      reject(new SnapshotTransportError("Extension runtime unavailable"))
      return
    }
    const done = (response: unknown) => {
      const error = runtime.lastError
      if (error) reject(new SnapshotTransportError(error.message ?? "sendMessage failed"))
      else if (!response || typeof response !== "object" || !("ok" in response))
        reject(new SnapshotTransportError("No snapshot handler"))
      else resolve(response as SnapshotRefreshResponse)
    }
    try {
      // Callback form: works with chrome.* in Chrome, Firefox (MV2) and Safari.
      const result = runtime.sendMessage(message, done) as unknown
      if (result && typeof (result as Promise<unknown>).then === "function")
        (result as Promise<unknown>).then(done, (e: unknown) =>
          reject(new SnapshotTransportError(String((e as Error)?.message ?? e)))
        )
    } catch (e) {
      reject(new SnapshotTransportError(String((e as Error)?.message ?? e)))
    }
  })
}

let batch: { force: boolean; promise: Promise<Snapshot> } | null = null

/**
 * Resolves with the background's snapshot (fresh, or still fresh enough when
 * `force` is false). Rejects with the API error (`{ message, status }`) or a
 * {@link SnapshotTransportError}.
 */
export function requestSnapshotRefresh({ force = false }: { force?: boolean } = {}): Promise<Snapshot> {
  if (batch) {
    if (force) batch.force = true
    return batch.promise
  }
  const current = { force, promise: null as unknown as Promise<Snapshot> }
  current.promise = new Promise<void>((resolve) => setTimeout(resolve, 0)).then(async () => {
    batch = null
    const response = await sendMessage({ type: SNAPSHOT_REFRESH_MESSAGE, force: current.force })
    if (response.ok) return (response as { snapshot: Snapshot }).snapshot
    throw (response as { error: unknown }).error
  })
  batch = current
  return current.promise
}

/** Test hook: forget a pending batch. */
export function resetSnapshotClient() {
  batch = null
}
