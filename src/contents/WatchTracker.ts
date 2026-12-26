import type { PlasmoCSConfig } from "plasmo"

import { harvestResumeBars, saveProgress } from "@/components/content/group-feed/watched"

/**
 * Records what the user watches on YouTube so the group feed can show
 * progress bars and hide watched videos (RSS has no watch history):
 *
 * - On watch/Shorts pages, the main <video>'s progress (ads skipped), saved
 *   at most every SAVE_EVERY ms and on pause/end/leave.
 * - After each navigation, the red resume bars YouTube itself draws on
 *   thumbnails (home, subscriptions, search, channel pages), which carry the
 *   account's real watch history for whatever is on screen.
 *
 * Storage is chrome.storage.local (see group-feed/watched.ts). No UI.
 */
export const config: PlasmoCSConfig = {
  matches: ["https://youtube.com/*", "https://www.youtube.com/*"],
  all_frames: false,
  run_at: "document_idle"
}

const SAVE_EVERY = 10_000

function currentVideoId(): string | null {
  if (location.pathname === "/watch") {
    // ytd-watch-flexy updates its video-id together with the player, so it
    // never credits progress to the previous video during SPA navigation.
    const flexy = document.querySelector("ytd-watch-flexy")?.getAttribute("video-id")
    const fromUrl = new URLSearchParams(location.search).get("v")
    return flexy && fromUrl && flexy !== fromUrl ? null : fromUrl
  }
  return location.pathname.match(/^\/shorts\/([\w-]{6,})/)?.[1] ?? null
}

const isAdPlaying = (video: HTMLVideoElement) =>
  !!video.closest(".ad-showing, .ad-interrupting")

let pending: Record<string, number> = {}
let lastSave = 0

function flush() {
  if (Object.keys(pending).length === 0) return
  const batch = pending
  pending = {}
  lastSave = Date.now()
  void saveProgress(batch)
}

function track(event: Event) {
  const video = event.target
  if (!(video instanceof HTMLVideoElement)) return
  if (!video.closest("#movie_player, #shorts-player, ytd-reel-video-renderer")) return
  if (isAdPlaying(video) || !Number.isFinite(video.duration) || video.duration < 1) return
  const videoId = currentVideoId()
  if (!videoId) return
  // Near the end counts as complete (end screens, credits).
  const nearEnd = video.duration > 120 && video.duration - video.currentTime < 20
  const fraction = nearEnd ? 1 : video.currentTime / video.duration
  pending[videoId] = Math.max(pending[videoId] ?? 0, fraction)
  if (event.type !== "timeupdate" || Date.now() - lastSave >= SAVE_EVERY) flush()
}

// Media events don't bubble; capture them at the document.
for (const type of ["timeupdate", "pause", "ended"]) document.addEventListener(type, track, true)
window.addEventListener("pagehide", flush)
document.addEventListener("visibilitychange", () => document.visibilityState === "hidden" && flush())

let harvestTimer: ReturnType<typeof setTimeout> | null = null
function scheduleHarvest(delay = 2500) {
  if (harvestTimer) clearTimeout(harvestTimer)
  harvestTimer = setTimeout(() => {
    harvestTimer = null
    const found = harvestResumeBars()
    if (Object.keys(found).length) void saveProgress(found)
  }, delay)
}

document.addEventListener("yt-navigate-start", flush)
document.addEventListener("yt-navigate-finish", () => scheduleHarvest())
// Infinite scroll adds thumbnails without a navigation.
window.addEventListener("scroll", () => scheduleHarvest(4000), { passive: true })
scheduleHarvest()
