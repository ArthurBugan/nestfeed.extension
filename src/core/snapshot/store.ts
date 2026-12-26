/**
 * The shared "session snapshot": the signed-in user plus every group (with
 * its channels), as last fetched by the background script. It lives in
 * `chrome.storage.local` so every content script, every tab and the side
 * panel can render from it immediately and stay in sync through
 * `chrome.storage.onChanged`.
 *
 * Only the background writes signed-in snapshots (see
 * src/background/snapshot.ts); extension pages may write a signed-out one on
 * logout.
 */
import type { GroupsResponse } from "@/hooks/useQuery/useGroups"
import type { User } from "@/hooks/useQuery/useUser"

/** Bump when the stored shape changes: older snapshots are then ignored. */
export const SNAPSHOT_VERSION = 1
export const SNAPSHOT_KEY = `nestfeed:snapshot:v${SNAPSHOT_VERSION}`

/** A snapshot older than this is shown but revalidated in the background. */
export const SNAPSHOT_STALE_MS = 60 * 1000

/** The one groups request the snapshot mirrors (see `useGroups`). */
export const SNAPSHOT_GROUPS_PARAMS = { limit: 100, includeChannels: true }

export interface SnapshotError {
  message: string
  status: number
}

export interface Snapshot {
  v: typeof SNAPSHOT_VERSION
  /** API origin the data came from; a snapshot from another one is ignored. */
  api: string
  status: "signed-in" | "signed-out"
  user: User | null
  /** `null` when signed out, or when the groups request failed. */
  groups: GroupsResponse | null
  groupsError?: SnapshotError | null
  /** When the requests that produced this snapshot were started (ms epoch). */
  fetchedAt: number
}

export const currentApi = () => process.env.PLASMO_PUBLIC_GROUPIFY_URL ?? ""

/** `chrome.storage.local`, or null outside an extension (or once the extension context is gone). */
function localArea(): chrome.storage.StorageArea | null {
  try {
    return typeof chrome !== "undefined" && chrome.storage?.local ? chrome.storage.local : null
  } catch {
    return null
  }
}

/** Validates a stored value; anything unknown (old version, other API) reads as "no snapshot". */
export function parseSnapshot(value: unknown, api = currentApi()): Snapshot | null {
  if (!value || typeof value !== "object") return null
  const snap = value as Partial<Snapshot>
  if (snap.v !== SNAPSHOT_VERSION || snap.api !== api) return null
  if (snap.status !== "signed-in" && snap.status !== "signed-out") return null
  if (typeof snap.fetchedAt !== "number") return null
  if (snap.status === "signed-in" && (!snap.user || typeof snap.user !== "object")) return null
  return snap as Snapshot
}

export function isSnapshotStale(snap: Snapshot, now = Date.now(), maxAge = SNAPSHOT_STALE_MS) {
  return now - snap.fetchedAt > maxAge || snap.fetchedAt > now + maxAge
}

/** Complete enough to answer both the user and the groups queries. */
export function isSnapshotComplete(snap: Snapshot) {
  return snap.status === "signed-out" || !!snap.groups
}

function getLocal(area: chrome.storage.StorageArea, key: string): Promise<Record<string, unknown>> {
  return new Promise((resolve, reject) => {
    // Callback form: works with chrome.* in Chrome, Firefox (MV2) and Safari.
    const result = area.get(key, (items) => {
      const error = typeof chrome !== "undefined" ? chrome.runtime?.lastError : undefined
      if (error) reject(new Error(error.message))
      else resolve(items ?? {})
    }) as unknown
    // Promise-only implementations (and test doubles) ignore the callback.
    if (result && typeof (result as Promise<unknown>).then === "function")
      (result as Promise<Record<string, unknown>>).then(resolve, reject)
  })
}

function setLocal(area: chrome.storage.StorageArea, items: Record<string, unknown>): Promise<void> {
  return new Promise((resolve, reject) => {
    const result = area.set(items, () => {
      const error = typeof chrome !== "undefined" ? chrome.runtime?.lastError : undefined
      if (error) reject(new Error(error.message))
      else resolve()
    }) as unknown
    if (result && typeof (result as Promise<unknown>).then === "function")
      (result as Promise<void>).then(resolve, reject)
  })
}

export async function readSnapshot(): Promise<Snapshot | null> {
  const area = localArea()
  if (!area) return null
  try {
    const items = await getLocal(area, SNAPSHOT_KEY)
    return parseSnapshot(items[SNAPSHOT_KEY])
  } catch {
    // e.g. "Extension context invalidated" in an orphaned content script.
    return null
  }
}

export async function writeSnapshot(snap: Snapshot): Promise<void> {
  const area = localArea()
  if (!area) return
  await setLocal(area, { [SNAPSHOT_KEY]: snap })
}

export function signedOutSnapshot(fetchedAt = Date.now()): Snapshot {
  return {
    v: SNAPSHOT_VERSION,
    api: currentApi(),
    status: "signed-out",
    user: null,
    groups: null,
    groupsError: null,
    fetchedAt
  }
}

/** Logout: every tab and script switches to signed-out at once. */
export async function writeSignedOutSnapshot(): Promise<void> {
  try {
    await writeSnapshot(signedOutSnapshot())
  } catch {
    // storage unavailable; the next refresh records the signed-out state
  }
}
