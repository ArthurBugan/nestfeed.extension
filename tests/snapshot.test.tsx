import { afterEach, beforeEach, describe, expect, it, mock } from "bun:test"
import { QueryClient } from "@tanstack/react-query"
import { renderHook, waitFor } from "@testing-library/react"

import {
  handleSnapshotMessage,
  refreshSnapshot,
  resetSnapshotBackground,
  type SnapshotFetchers
} from "@/background/snapshot"
import { resetSnapshotClient, requestSnapshotRefresh, SnapshotTransportError } from "@/core/snapshot/client"
import { SNAPSHOT_REFRESH_MESSAGE } from "@/core/snapshot/messages"
import {
  applySnapshot,
  coversGroupsParams,
  installSnapshotSync
} from "@/core/snapshot/query-sync"
import {
  isSnapshotComplete,
  isSnapshotStale,
  parseSnapshot,
  readSnapshot,
  signedOutSnapshot,
  SNAPSHOT_KEY,
  SNAPSHOT_STALE_MS,
  SNAPSHOT_VERSION,
  writeSignedOutSnapshot,
  writeSnapshot,
  type Snapshot
} from "@/core/snapshot/store"
import type { GroupsResponse } from "@/hooks/useQuery/useGroups"
import { useGroups } from "@/hooks/useQuery/useGroups"
import { useUser } from "@/hooks/useQuery/useUser"

import { API, jsonResponse, mockFetch, wrapperFor } from "./helpers"

type ChromeStub = typeof chrome
const chromeStub = (globalThis as unknown as { chrome: ChromeStub }).chrome
const realFetch = globalThis.fetch
const realSet = chromeStub.storage.local.set
const realOnChanged = chromeStub.storage.onChanged
const realSendMessage = chromeStub.runtime.sendMessage

type ChangeListener = (changes: Record<string, chrome.storage.StorageChange>, area: string) => void
let changeListeners: Set<ChangeListener>

/** Makes chrome.storage.local.set emit onChanged like the real API. */
function installStorageEvents() {
  changeListeners = new Set()
  const local = chromeStub.storage.local
  ;(local as unknown as { set: unknown }).set = async (items: Record<string, unknown>) => {
    const before = await local.get(Object.keys(items))
    await (realSet as unknown as (i: Record<string, unknown>) => Promise<void>).call(local, items)
    const changes = Object.fromEntries(
      Object.keys(items).map((k) => [k, { oldValue: before[k], newValue: items[k] }])
    )
    for (const fn of changeListeners) fn(changes, "local")
  }
  ;(chromeStub.storage as unknown as { onChanged: unknown }).onChanged = {
    addListener: (fn: ChangeListener) => changeListeners.add(fn),
    removeListener: (fn: ChangeListener) => changeListeners.delete(fn),
    hasListener: (fn: ChangeListener) => changeListeners.has(fn)
  }
}

/** Routes runtime messages straight to the background handler, as the browser would. */
function connectBackground(fetchers?: SnapshotFetchers) {
  const sent: unknown[] = []
  ;(chromeStub.runtime as unknown as { sendMessage: unknown }).sendMessage = (
    message: unknown,
    callback?: (response: unknown) => void
  ) => {
    sent.push(message)
    handleSnapshotMessage(message, fetchers).then((response) => callback?.(response))
  }
  return sent
}

const now = Date.now()
const user = { id: "u1", email: "a@b.c", name: "Ann" }
const groupsPage = (names: string[]): GroupsResponse => ({
  data: names.map((name, i) => ({
    id: `g${i + 1}`,
    name,
    channelCount: 0,
    channels: [],
    createdAt: "",
    updatedAt: ""
  })),
  pagination: { page: 1, limit: 100, total: names.length, totalPages: 1 } as never
})

const snapshot = (overrides: Partial<Snapshot> = {}): Snapshot => ({
  v: SNAPSHOT_VERSION,
  api: API,
  status: "signed-in",
  user,
  groups: groupsPage(["Music"]),
  groupsError: null,
  fetchedAt: now,
  ...overrides
})

function fetchers(overrides: Partial<Record<keyof SnapshotFetchers, () => Promise<unknown>>> = {}) {
  return {
    fetchUser: mock(overrides.fetchUser ?? (async () => user)),
    fetchGroups: mock(overrides.fetchGroups ?? (async () => groupsPage(["Music", "Jazz"])))
  } as unknown as SnapshotFetchers & {
    fetchUser: ReturnType<typeof mock>
    fetchGroups: ReturnType<typeof mock>
  }
}

beforeEach(async () => {
  await chromeStub.storage.local.clear()
  resetSnapshotBackground()
  resetSnapshotClient()
})

afterEach(() => {
  globalThis.fetch = realFetch
  ;(chromeStub.storage.local as unknown as { set: unknown }).set = realSet
  ;(chromeStub.storage as unknown as { onChanged: unknown }).onChanged = realOnChanged
  ;(chromeStub.runtime as unknown as { sendMessage: unknown }).sendMessage = realSendMessage
})

describe("snapshot store", () => {
  it("round-trips through chrome.storage.local under a versioned key", async () => {
    expect(SNAPSHOT_KEY).toBe(`nestfeed:snapshot:v${SNAPSHOT_VERSION}`)
    expect(await readSnapshot()).toBeNull()
    await writeSnapshot(snapshot())
    expect(await readSnapshot()).toEqual(snapshot())
  })

  it("ignores snapshots of another version, API origin or shape", () => {
    expect(parseSnapshot(snapshot())).not.toBeNull()
    expect(parseSnapshot({ ...snapshot(), v: 0 })).toBeNull()
    expect(parseSnapshot({ ...snapshot(), api: "https://other.test" })).toBeNull()
    expect(parseSnapshot({ ...snapshot(), status: "weird" })).toBeNull()
    expect(parseSnapshot({ ...snapshot(), fetchedAt: "now" })).toBeNull()
    expect(parseSnapshot({ ...snapshot(), user: null })).toBeNull()
    expect(parseSnapshot(null)).toBeNull()
    expect(parseSnapshot(signedOutSnapshot())).not.toBeNull()
  })

  it("is stale after a minute (or when dated in the future)", () => {
    const snap = snapshot({ fetchedAt: 1_000_000 })
    expect(isSnapshotStale(snap, 1_000_000 + SNAPSHOT_STALE_MS)).toBe(false)
    expect(isSnapshotStale(snap, 1_000_000 + SNAPSHOT_STALE_MS + 1)).toBe(true)
    expect(isSnapshotStale(snap, 1_000_000 - SNAPSHOT_STALE_MS - 1)).toBe(true)
  })

  it("is complete when signed out or holding groups", () => {
    expect(isSnapshotComplete(snapshot())).toBe(true)
    expect(isSnapshotComplete(signedOutSnapshot())).toBe(true)
    expect(isSnapshotComplete(snapshot({ groups: null }))).toBe(false)
  })

  it("writes a signed-out snapshot on logout", async () => {
    await writeSnapshot(snapshot())
    await writeSignedOutSnapshot()
    const stored = await readSnapshot()
    expect(stored?.status).toBe("signed-out")
    expect(stored?.user).toBeNull()
    expect(stored?.groups).toBeNull()
  })
})

describe("background refresh", () => {
  it("fetches /me and the groups list in parallel and stores the snapshot", async () => {
    const f = fetchers()
    const snap = await refreshSnapshot({}, f)
    expect(snap.status).toBe("signed-in")
    expect(snap.user).toEqual(user)
    expect(snap.groups?.data.map((g) => g.name)).toEqual(["Music", "Jazz"])
    expect(Math.abs(snap.fetchedAt - Date.now())).toBeLessThan(1000)
    expect(await readSnapshot()).toEqual(snap)
    expect(f.fetchUser).toHaveBeenCalledTimes(1)
    expect(f.fetchGroups).toHaveBeenCalledTimes(1)
  })

  it("serves a fresh stored snapshot without a request unless forced", async () => {
    await writeSnapshot(snapshot({ fetchedAt: Date.now() }))
    const f = fetchers()
    expect((await refreshSnapshot({}, f)).groups?.data).toHaveLength(1)
    expect(f.fetchUser).not.toHaveBeenCalled()
    expect((await refreshSnapshot({ force: true }, f)).groups?.data).toHaveLength(2)
    expect(f.fetchUser).toHaveBeenCalledTimes(1)
  })

  it("refetches a stale or incomplete snapshot", async () => {
    await writeSnapshot(snapshot({ fetchedAt: Date.now() - SNAPSHOT_STALE_MS - 1 }))
    const f = fetchers()
    await refreshSnapshot({}, f)
    expect(f.fetchUser).toHaveBeenCalledTimes(1)
    await writeSnapshot(snapshot({ fetchedAt: Date.now(), groups: null }))
    await refreshSnapshot({}, f)
    expect(f.fetchUser).toHaveBeenCalledTimes(2)
  })

  it("records signed-out on a 401 from /me", async () => {
    await writeSnapshot(snapshot())
    const f = fetchers({
      fetchUser: async () => Promise.reject({ message: "Unauthorized", status: 401 }),
      fetchGroups: async () => Promise.reject({ message: "Unauthorized", status: 401 })
    })
    const snap = await refreshSnapshot({ force: true }, f)
    expect(snap.status).toBe("signed-out")
    expect((await readSnapshot())?.status).toBe("signed-out")
  })

  it("keeps the last good snapshot on network errors", async () => {
    const previous = snapshot({ fetchedAt: 1 })
    await writeSnapshot(previous)
    const f = fetchers({ fetchUser: async () => Promise.reject({ message: "offline", status: 0 }) })
    await expect(refreshSnapshot({}, f)).rejects.toEqual({ message: "offline", status: 0 })
    expect(await readSnapshot()).toEqual(previous)
  })

  it("keeps the same user's previous groups when only the groups request fails", async () => {
    await writeSnapshot(snapshot({ fetchedAt: 1 }))
    const f = fetchers({ fetchGroups: async () => Promise.reject({ message: "boom", status: 500 }) })
    const snap = await refreshSnapshot({}, f)
    expect(snap.groups?.data.map((g) => g.name)).toEqual(["Music"])
    expect(snap.groupsError).toEqual({ message: "boom", status: 500 })
  })

  it("dedupes concurrent refreshes and re-runs once for a forced one", async () => {
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    let calls = 0
    const f = fetchers({
      fetchUser: async () => {
        calls++
        if (calls === 1) await gate
        return user
      }
    })
    const a = refreshSnapshot({}, f)
    const b = refreshSnapshot({}, f)
    while (calls === 0) await new Promise((r) => setTimeout(r, 1))
    const c = refreshSnapshot({ force: true }, f)
    const d = refreshSnapshot({ force: true }, f)
    release()
    await Promise.all([a, b, c, d])
    expect(calls).toBe(2)
    expect(await a).toBe(await b)
    expect(await c).toBe(await d)
    expect(await c).not.toBe(await a)
  })

  it("answers runtime messages through the real API client (cookies included)", async () => {
    const fetchMock = mockFetch((url) =>
      url.endsWith("/me") ? jsonResponse(user) : jsonResponse(groupsPage(["Music"]))
    )
    const response = await handleSnapshotMessage({ type: SNAPSHOT_REFRESH_MESSAGE })
    expect(response?.ok).toBe(true)
    const urls = fetchMock.mock.calls.map(([u]) => String(u)).sort()
    expect(urls).toEqual([
      `${API}/api/v3/groups?limit=100&includeChannels=true&include=channels`,
      `${API}/me`
    ])
    for (const [, init] of fetchMock.mock.calls) expect((init as RequestInit).credentials).toBe("include")
    expect(await handleSnapshotMessage({ type: "other" })).toBeUndefined()
  })

  it("reports API errors in the message response", async () => {
    mockFetch(() => jsonResponse({ message: "down" }, 503))
    const response = await handleSnapshotMessage({ type: SNAPSHOT_REFRESH_MESSAGE, force: true })
    expect(response).toEqual({ ok: false, error: { message: "down", status: 503 } })
  })
})

describe("content-side sync", () => {
  const newClient = () =>
    new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: Infinity } } })

  it("only covers the snapshot's groups request", () => {
    expect(coversGroupsParams({ limit: 100, includeChannels: true })).toBe(true)
    expect(coversGroupsParams({ limit: 100 })).toBe(true)
    expect(coversGroupsParams({ limit: 100, search: "x" })).toBe(false)
    expect(coversGroupsParams({ limit: 100, page: 2 })).toBe(false)
    expect(coversGroupsParams({ limit: 50 })).toBe(false)
    expect(coversGroupsParams(undefined)).toBe(false)
  })

  it("renders user and groups from the stored snapshot without any request", async () => {
    installStorageEvents()
    const sent = connectBackground(fetchers())
    await writeSnapshot(snapshot({ fetchedAt: Date.now() }))
    const fetchMock = mockFetch()
    const client = newClient()
    const uninstall = installSnapshotSync(client)
    const wrapper = wrapperFor(client)
    const { result } = renderHook(
      () => ({ user: useUser(), groups: useGroups({ limit: 100, includeChannels: true }) }),
      { wrapper }
    )
    await waitFor(() => expect(result.current.groups.isSuccess).toBe(true))
    expect(result.current.user.userData).toEqual(user)
    expect(result.current.groups.data?.data.map((g) => g.name)).toEqual(["Music"])
    expect(fetchMock).not.toHaveBeenCalled()
    expect(sent).toHaveLength(0)
    uninstall()
  })

  it("shows a stale snapshot at once and revalidates it in the background", async () => {
    installStorageEvents()
    let release!: () => void
    const gate = new Promise<void>((r) => (release = r))
    const f = fetchers({ fetchUser: async () => (await gate, user) })
    const sent = connectBackground(f)
    await writeSnapshot(snapshot({ fetchedAt: Date.now() - SNAPSHOT_STALE_MS - 5 }))
    const client = newClient()
    const uninstall = installSnapshotSync(client)
    const { result } = renderHook(() => useGroups({ limit: 100, includeChannels: true }), {
      wrapper: wrapperFor(client)
    })
    await waitFor(() => expect(result.current.data?.data.map((g) => g.name)).toEqual(["Music"]))
    await waitFor(() => expect(f.fetchUser).toHaveBeenCalledTimes(1))
    release()
    // …then the refreshed snapshot arrives through storage.onChanged.
    await waitFor(() =>
      expect(result.current.data?.data.map((g) => g.name)).toEqual(["Music", "Jazz"])
    )

    expect(sent).toEqual([{ type: SNAPSHOT_REFRESH_MESSAGE, force: false }])
    expect(f.fetchUser).toHaveBeenCalledTimes(1)
    uninstall()
  })

  it("asks the background on first load when there is no snapshot", async () => {
    installStorageEvents()
    const f = fetchers()
    connectBackground(f)
    const client = newClient()
    const uninstall = installSnapshotSync(client)
    const { result } = renderHook(() => useUser(), { wrapper: wrapperFor(client) })
    await waitFor(() => expect(result.current.userData).toEqual(user))
    expect(f.fetchUser).toHaveBeenCalledTimes(1)
    uninstall()
  })

  it("forces a background refresh on invalidation (e.g. after a mutation)", async () => {
    installStorageEvents()
    const f = fetchers()
    const sent = connectBackground(f)
    await writeSnapshot(snapshot({ fetchedAt: Date.now() }))
    const client = newClient()
    const uninstall = installSnapshotSync(client)
    const { result } = renderHook(() => useGroups({ limit: 100, includeChannels: true }), {
      wrapper: wrapperFor(client)
    })
    await waitFor(() => expect(result.current.data?.data).toHaveLength(1))
    await client.invalidateQueries({ queryKey: ["groups"] })
    await waitFor(() => expect(result.current.data?.data).toHaveLength(2))
    expect(sent).toEqual([{ type: SNAPSHOT_REFRESH_MESSAGE, force: true }])
    uninstall()
  })

  it("pushes snapshots written elsewhere (other tab/script) into the cache", async () => {
    installStorageEvents()
    const client = newClient()
    const uninstall = installSnapshotSync(client)
    const key = ["groups", { limit: 100, includeChannels: true }]
    client.setQueryData(key, groupsPage(["Old"]), { updatedAt: 1 })
    client.setQueryData(["user"], user, { updatedAt: 1 })

    await writeSnapshot(snapshot({ groups: groupsPage(["Music", "Jazz", "Rock"]) }))
    expect(client.getQueryData<GroupsResponse>(key)?.data).toHaveLength(3)
    expect(client.getQueryState(key)?.dataUpdatedAt).toBe(now)

    await writeSignedOutSnapshot()
    expect(client.getQueryData(["user"])).toBeNull()
    uninstall()
  })

  it("does not overwrite newer (optimistic) data with an older snapshot", () => {
    const client = newClient()
    const key = ["groups", { limit: 100, includeChannels: true }]
    client.setQueryData(key, groupsPage(["Optimistic"]), { updatedAt: now + 10 })
    applySnapshot(client, snapshot({ fetchedAt: now }), null)
    expect(client.getQueryData<GroupsResponse>(key)?.data[0].name).toBe("Optimistic")
    applySnapshot(client, snapshot({ fetchedAt: now + 20 }), null)
    expect(client.getQueryData<GroupsResponse>(key)?.data[0].name).toBe("Music")
  })

  it("invalidates uncovered group queries when the groups changed", () => {
    const client = newClient()
    const invalidate = mock(client.invalidateQueries.bind(client))
    client.invalidateQueries = invalidate as never
    applySnapshot(client, snapshot(), snapshot())
    expect(invalidate).not.toHaveBeenCalled()
    applySnapshot(client, snapshot({ groups: groupsPage(["Other"]) }), snapshot())
    expect(invalidate.mock.calls.map(([f]) => (f as { queryKey: unknown }).queryKey)).toEqual([
      ["groups"],
      ["group"]
    ])
  })

  it("fails group queries as 401 without a request when signed out", async () => {
    installStorageEvents()
    await writeSnapshot(signedOutSnapshot())
    const fetchMock = mockFetch()
    const client = newClient()
    const uninstall = installSnapshotSync(client)
    const { result } = renderHook(
      () => ({ user: useUser(), groups: useGroups({ limit: 100 }) }),
      { wrapper: wrapperFor(client) }
    )
    await waitFor(() => expect(result.current.groups.isError).toBe(true))
    expect(result.current.groups.error).toEqual({ message: "Unauthorized", status: 401 } as never)
    expect(result.current.user.userData).toBeNull()
    expect(fetchMock).not.toHaveBeenCalled()
    uninstall()
  })

  it("falls back to fetching directly when the background is unreachable", async () => {
    installStorageEvents()
    ;(chromeStub.runtime as unknown as { sendMessage: unknown }).sendMessage = (
      _m: unknown,
      callback: (r: unknown) => void
    ) => callback(undefined)
    await expect(requestSnapshotRefresh()).rejects.toBeInstanceOf(SnapshotTransportError)
    const fetchMock = mockFetch(() => jsonResponse(user))
    const client = newClient()
    const uninstall = installSnapshotSync(client)
    const { result } = renderHook(() => useUser(), { wrapper: wrapperFor(client) })
    await waitFor(() => expect(result.current.userData).toEqual(user))
    expect(String(fetchMock.mock.calls[0][0])).toBe(`${API}/me`)
    uninstall()
  })

  it("batches refresh requests made in the same tick", async () => {
    const sent = connectBackground(fetchers())
    await Promise.all([
      requestSnapshotRefresh(),
      requestSnapshotRefresh({ force: true }),
      requestSnapshotRefresh()
    ])
    expect(sent).toEqual([{ type: SNAPSHOT_REFRESH_MESSAGE, force: true }])
  })

  it("refreshes the snapshot after any successful mutation", async () => {
    const sent = connectBackground(fetchers())
    const client = newClient()
    const uninstall = installSnapshotSync(client)
    await client.getMutationCache().build(client, { mutationFn: async () => "ok" }).execute(undefined)
    await waitFor(() => expect(sent).toEqual([{ type: SNAPSHOT_REFRESH_MESSAGE, force: true }]))
    uninstall()
  })
})
