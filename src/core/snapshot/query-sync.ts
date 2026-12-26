/**
 * Glue between the background snapshot and TanStack Query.
 *
 * A QueryClient opts in with {@link installSnapshotSync} (content scripts via
 * ContentRoot, the side panel, the options page). For such a client the
 * `["user"]` query and the `["groups", params]` queries that match the
 * snapshot's request (see {@link coversGroupsParams}) are answered from the
 * stored snapshot instead of the network:
 *
 * - first load: the stored snapshot is returned right away (stale or not);
 *   a stale one is revalidated by the background in the meantime;
 * - refetch (invalidation after a mutation, `refetch()`, "retry"): the
 *   background is asked for a forced refresh, so the new snapshot reaches
 *   every script and every tab;
 * - `chrome.storage.onChanged` pushes each new snapshot into the cache.
 *
 * Clients without the sync (unit tests, contexts with no extension runtime)
 * and requests the background cannot serve keep fetching directly.
 */
import type { QueryClient, QueryFunctionContext, QueryKey } from "@tanstack/react-query"

import type { GroupsResponse } from "@/hooks/useQuery/useGroups"
import type { User } from "@/hooks/useQuery/useUser"

import { requestSnapshotRefresh, SnapshotTransportError } from "./client"
import {
  isSnapshotComplete,
  isSnapshotStale,
  parseSnapshot,
  readSnapshot,
  SNAPSHOT_GROUPS_PARAMS,
  SNAPSHOT_KEY,
  type Snapshot
} from "./store"
import { t } from "@/lib/i18n"

const synced = new WeakSet<QueryClient>()

export const isSnapshotSynced = (client: QueryClient | undefined) => !!client && synced.has(client)

type GroupsParams = {
  page?: number
  limit?: number
  search?: string
  includeChannels?: boolean
} | undefined

/**
 * The snapshot holds the first page of up to 100 groups with their channels,
 * which also answers the same list without channels (an extra field).
 */
export function coversGroupsParams(params: GroupsParams) {
  return (
    !!params &&
    params.limit === SNAPSHOT_GROUPS_PARAMS.limit &&
    !params.search &&
    (params.page === undefined || params.page === 1)
  )
}

const isCoveredGroupsKey = (key: QueryKey) =>
  key[0] === "groups" && key.length === 2 && coversGroupsParams(key[1] as GroupsParams)

const unauthorized = () => ({ message: "Unauthorized", status: 401 })

/**
 * Asks the background to revalidate once this query has stored the (stale)
 * snapshot it is being given, so the fresh one, stamped later, replaces it.
 */
function revalidateAfterSettle(client: QueryClient, queryKey: QueryKey) {
  const cache = client.getQueryCache()
  const query = cache.find({ queryKey, exact: true })
  let done = false
  const fire = () => {
    if (done) return
    done = true
    unsubscribe()
    clearTimeout(timer)
    requestSnapshotRefresh().catch(() => undefined)
  }
  const unsubscribe = cache.subscribe((event) => {
    if (event.query === query && event.query.state.fetchStatus !== "fetching") fire()
  })
  const timer = setTimeout(fire, query ? 5000 : 0)
}

/**
 * Snapshot for a query function run, or `null` when the caller should fetch
 * directly (background unreachable).
 */
async function snapshotFor(
  context: Pick<QueryFunctionContext, "client" | "queryKey">,
  usable: (snap: Snapshot) => boolean
): Promise<Snapshot | null> {
  const state = context.client.getQueryState(context.queryKey)
  // Data already shown (or explicitly invalidated) means a refetch: get the
  // server's current state. An errored query without data (e.g. remounted
  // after a failure) is treated like a first load so remounts do not hammer
  // the API.
  const refetch = !!state && (state.isInvalidated || state.dataUpdatedAt > 0)

  if (!refetch) {
    const stored = await readSnapshot()
    if (stored && usable(stored)) {
      if (isSnapshotStale(stored)) revalidateAfterSettle(context.client, context.queryKey)
      return stored
    }
  }
  try {
    return await requestSnapshotRefresh({ force: refetch })
  } catch (error) {
    if (error instanceof SnapshotTransportError) return null
    throw error
  }
}

/** `["user"]` query function: `null` when signed out. */
export async function userQueryFn(
  context: Pick<QueryFunctionContext, "client" | "queryKey">,
  fetchDirect: () => Promise<User>
): Promise<User | null> {
  if (!isSnapshotSynced(context.client)) return fetchDirect()
  const snap = await snapshotFor(context, () => true)
  if (!snap) return fetchDirect()
  return snap.status === "signed-in" ? snap.user : null
}

/** `["groups", params]` query function. */
export async function groupsQueryFn(
  context: Pick<QueryFunctionContext, "client" | "queryKey">,
  params: GroupsParams,
  fetchDirect: () => Promise<GroupsResponse>
): Promise<GroupsResponse> {
  if (!isSnapshotSynced(context.client) || !coversGroupsParams(params)) return fetchDirect()
  const snap = await snapshotFor(context, isSnapshotComplete)
  if (!snap) return fetchDirect()
  if (snap.status === "signed-out") throw unauthorized()
  if (!snap.groups) throw snap.groupsError ?? { message: t("apiGenericError"), status: 0 }
  return snap.groups
}

const groupsSignature = (snap: Snapshot | null) =>
  snap?.status === "signed-in" ? JSON.stringify(snap.groups ?? null) : null

/** Pushes a new snapshot into a client's cache. */
export function applySnapshot(client: QueryClient, snap: Snapshot | null, previous: Snapshot | null) {
  if (!snap) return

  if (snap.status === "signed-out") {
    client.setQueryData(["user"], null, { updatedAt: snap.fetchedAt })
    if (previous?.status !== "signed-out") {
      // Re-run active group queries (they now fail as 401 without a request)
      // and drop everything else user-scoped.
      client.resetQueries({ queryKey: ["groups"] })
      client.removeQueries({ queryKey: ["group"] })
    }
    return
  }

  const currentUser = client.getQueryData<User | null>(["user"])
  if (JSON.stringify(currentUser ?? null) !== JSON.stringify(snap.user))
    client.setQueryData(["user"], snap.user, { updatedAt: snap.fetchedAt })

  if (!snap.groups) return
  for (const query of client.getQueryCache().findAll({ queryKey: ["groups"] })) {
    if (!isCoveredGroupsKey(query.queryKey)) continue
    // Data written after this snapshot's requests started (an optimistic
    // update, a newer fetch) wins.
    if (query.state.dataUpdatedAt > snap.fetchedAt) continue
    client.setQueryData(query.queryKey, snap.groups, { updatedAt: snap.fetchedAt })
  }

  if (previous && groupsSignature(previous) !== groupsSignature(snap)) {
    // Lists the snapshot does not cover, and single-group views, may be out of date.
    client.invalidateQueries({
      queryKey: ["groups"],
      predicate: (query) => !isCoveredGroupsKey(query.queryKey)
    })
    client.invalidateQueries({ queryKey: ["group"] })
  }
}

/**
 * Opts a QueryClient into the snapshot (idempotent). Returns an uninstall
 * function (used by tests).
 */
export function installSnapshotSync(client: QueryClient): () => void {
  if (synced.has(client)) return () => undefined

  let onChanged: Parameters<typeof chrome.storage.onChanged.addListener>[0] | null = null
  try {
    if (typeof chrome !== "undefined" && chrome.storage?.onChanged) {
      onChanged = (changes, areaName) => {
        if (areaName !== "local" || !(SNAPSHOT_KEY in changes)) return
        const change = changes[SNAPSHOT_KEY]
        applySnapshot(client, parseSnapshot(change.newValue), parseSnapshot(change.oldValue))
      }
      chrome.storage.onChanged.addListener(onChanged)
    }
  } catch {
    // no extension storage here (or the context is gone): queries fetch directly
    return () => undefined
  }
  synced.add(client)

  // A successful mutation changes server state: refresh the snapshot so other
  // tabs and scripts see it (invalidations refresh this client's own queries).
  const unsubscribe = client.getMutationCache().subscribe((event) => {
    if (event.type === "updated" && event.action.type === "success")
      requestSnapshotRefresh({ force: true }).catch(() => undefined)
  })

  return () => {
    synced.delete(client)
    unsubscribe()
    try {
      if (onChanged) chrome.storage.onChanged.removeListener(onChanged)
    } catch {
      // ignore
    }
  }
}
