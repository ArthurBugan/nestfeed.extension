import { useEffect, useState } from "react"

/**
 * Small typed wrapper over `chrome.storage.local` for per-user UI state that
 * every content script and tab shares (last-seen times, watched videos, feed
 * preferences, feed digests). Writes notify listeners in the same script
 * immediately and other scripts/tabs through `storage.onChanged`. Every call
 * degrades to a no-op when the extension context is gone (after an update the
 * old content scripts keep running without `chrome.*`).
 */

type Listener = (value: unknown) => void

const listeners = new Map<string, Set<Listener>>()
let chromeListenerAttached = false

function area(): chrome.storage.StorageArea | null {
  try {
    return globalThis.chrome?.storage?.local ?? null
  } catch {
    return null
  }
}

function notify(key: string, value: unknown) {
  for (const listener of listeners.get(key) ?? []) listener(value)
}

function attachChromeListener() {
  if (chromeListenerAttached) return
  try {
    globalThis.chrome?.storage?.onChanged?.addListener((changes, areaName) => {
      if (areaName !== "local") return
      for (const [key, change] of Object.entries(changes)) {
        if (listeners.has(key)) notify(key, change.newValue)
      }
    })
    chromeListenerAttached = true
  } catch {
    // Context invalidated: same-script notifications still work.
  }
}

export async function readKey<T>(key: string): Promise<T | undefined> {
  try {
    const result = await area()?.get(key)
    return result?.[key] as T | undefined
  } catch {
    return undefined
  }
}

export async function writeKey<T>(key: string, value: T): Promise<void> {
  notify(key, value)
  try {
    await area()?.set({ [key]: value })
  } catch {
    // Quota or invalidated context; the in-memory notification already ran.
  }
}

/** Per-key queue so read-modify-write updates from one script never interleave. */
const queues = new Map<string, Promise<unknown>>()

/**
 * Read-modify-write. Returning the previous value unchanged skips the write.
 * (Tabs can still race each other; every value stored this way is merged
 * monotonically, so a lost update only delays an indicator.)
 */
export function updateKey<T>(key: string, update: (prev: T | undefined) => T): Promise<T> {
  const run = (queues.get(key) ?? Promise.resolve()).then(async () => {
    const prev = await readKey<T>(key)
    const next = update(prev)
    if (next !== prev) await writeKey(key, next)
    return next
  })
  queues.set(
    key,
    run.catch(() => undefined)
  )
  return run
}

export function watchKey<T>(key: string, listener: (value: T | undefined) => void): () => void {
  attachChromeListener()
  let set = listeners.get(key)
  if (!set) listeners.set(key, (set = new Set()))
  const entry = listener as Listener
  set.add(entry)
  return () => {
    set.delete(entry)
  }
}

/**
 * Current value of a stored key, kept in sync across scripts and tabs.
 * `undefined` until the first read resolves (use `loaded` to tell apart).
 */
export function useStoredValue<T>(key: string): { value: T | undefined; loaded: boolean } {
  const [state, setState] = useState<{ value: T | undefined; loaded: boolean }>({
    value: undefined,
    loaded: false
  })
  useEffect(() => {
    let active = true
    const stop = watchKey<T>(key, (value) => active && setState({ value, loaded: true }))
    void readKey<T>(key).then((value) => {
      if (active) setState((prev) => (prev.loaded ? prev : { value, loaded: true }))
    })
    return () => {
      active = false
      stop()
    }
  }, [key])
  return state
}
