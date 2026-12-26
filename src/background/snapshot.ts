/**
 * Background owner of the session snapshot (src/core/snapshot/store.ts):
 * fetches `/me` and the groups list (with channels) through the shared API
 * client and stores the result in chrome.storage.local. Content scripts and
 * the side panel ask for a refresh with a runtime message and pick up the
 * new snapshot from `chrome.storage.onChanged`.
 *
 * Nothing here relies on in-memory state surviving: an MV3 service worker can
 * be suspended at any time, so the stored snapshot is the source of truth and
 * the in-flight bookkeeping below only dedupes concurrent requests.
 */
import { apiClient, type ApiError } from "@/hooks/api/api-client"
import { getGroups } from "@/hooks/useQuery/useGroups"
import type { User } from "@/hooks/useQuery/useUser"

import {
  isSnapshotRefreshRequest,
  type SnapshotRefreshResponse
} from "@/core/snapshot/messages"
import {
  currentApi,
  isSnapshotComplete,
  isSnapshotStale,
  readSnapshot,
  signedOutSnapshot,
  SNAPSHOT_GROUPS_PARAMS,
  SNAPSHOT_VERSION,
  writeSnapshot,
  type Snapshot,
  type SnapshotError
} from "@/core/snapshot/store"
import { t } from "@/lib/i18n"

export interface SnapshotFetchers {
  fetchUser: () => Promise<User>
  fetchGroups: () => Promise<Snapshot["groups"]>
}

const defaultFetchers: SnapshotFetchers = {
  fetchUser: () => apiClient.get<User>("/me"),
  fetchGroups: () => getGroups(SNAPSHOT_GROUPS_PARAMS)
}

const toError = (error: unknown): SnapshotError => {
  const e = (error ?? {}) as Partial<ApiError>
  return {
    message: typeof e.message === "string" ? e.message : t("apiGenericError"),
    status: typeof e.status === "number" ? e.status : 0
  }
}

/**
 * One network round: `/me` and the groups list in parallel. A 401 on `/me`
 * records the signed-out state; network/server errors leave the stored
 * snapshot alone (the last good data keeps rendering) and reject.
 */
async function fetchSnapshot(fetchers: SnapshotFetchers): Promise<Snapshot> {
  const fetchedAt = Date.now()
  const [user, groups] = await Promise.allSettled([fetchers.fetchUser(), fetchers.fetchGroups()])

  if (user.status === "rejected") {
    const error = toError(user.reason)
    if (error.status === 401 || error.status === 403) {
      const snap = signedOutSnapshot(fetchedAt)
      await writeSnapshot(snap)
      return snap
    }
    throw error
  }

  let groupsData: Snapshot["groups"] = null
  let groupsError: SnapshotError | null = null
  if (groups.status === "fulfilled") {
    groupsData = groups.value
  } else {
    groupsError = toError(groups.reason)
    // Keep showing the previous groups of the same user rather than nothing.
    const previous = await readSnapshot()
    if (previous?.status === "signed-in" && previous.user?.id === user.value?.id)
      groupsData = previous.groups
  }

  const snap: Snapshot = {
    v: SNAPSHOT_VERSION,
    api: currentApi(),
    status: "signed-in",
    user: user.value,
    groups: groupsData,
    groupsError,
    fetchedAt
  }
  await writeSnapshot(snap)
  return snap
}

let inflight: Promise<Snapshot> | null = null
let rerun: Promise<Snapshot> | null = null

/**
 * Returns a snapshot that reflects the server state as of (at least) this
 * call when `force` is set; otherwise the stored one if it is fresh and
 * complete. Concurrent calls share one request; a forced call made while a
 * request is in flight waits for one follow-up request (so a refresh asked
 * for right after a mutation never returns pre-mutation data).
 */
export async function refreshSnapshot(
  { force = false }: { force?: boolean } = {},
  fetchers: SnapshotFetchers = defaultFetchers
): Promise<Snapshot> {
  if (!force) {
    if (inflight) return inflight
    const stored = await readSnapshot()
    if (stored && isSnapshotComplete(stored) && !isSnapshotStale(stored)) return stored
    if (inflight) return inflight
  }

  if (inflight) {
    if (!rerun) {
      rerun = inflight
        .catch(() => undefined)
        .then(() => {
          rerun = null
          return start(fetchers)
        })
    }
    return rerun
  }
  return start(fetchers)
}

function start(fetchers: SnapshotFetchers): Promise<Snapshot> {
  const run = fetchSnapshot(fetchers).finally(() => {
    if (inflight === run) inflight = null
  })
  inflight = run
  return run
}

export async function handleSnapshotMessage(
  message: unknown,
  fetchers: SnapshotFetchers = defaultFetchers
): Promise<SnapshotRefreshResponse | undefined> {
  if (!isSnapshotRefreshRequest(message)) return undefined
  try {
    return { ok: true, snapshot: await refreshSnapshot({ force: !!message.force }, fetchers) }
  } catch (error) {
    return { ok: false, error: toError(error) }
  }
}

/** Registers the runtime message handler (chrome.* works in Chrome, Firefox and Safari). */
export function registerSnapshotHandler() {
  if (typeof chrome === "undefined" || !chrome.runtime?.onMessage) return
  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!isSnapshotRefreshRequest(message)) return undefined
    handleSnapshotMessage(message).then(sendResponse)
    return true // async response
  })
}

/** Test hook. */
export function resetSnapshotBackground() {
  inflight = null
  rerun = null
}
