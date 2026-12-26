import cssText from "data-text:../style.css"
import type { PlasmoCSConfig } from "plasmo"

import { CommandPaletteLauncher } from "@/components/content/command-palette/command-palette"

/**
 * Command palette (Alt/Option+G by default, rebindable as the
 * `open-command-palette` browser command; "g g" also opens it): jump to a
 * group's feed or a saved channel and run page actions from the keyboard.
 * No anchor, so Plasmo mounts one empty host per page; the palette renders
 * into its own overlay root (which carries the stylesheet).
 */
export const config: PlasmoCSConfig = {
  matches: ["https://www.youtube.com/*", "https://youtube.com/*"],
  all_frames: false
}

export default function CommandPaletteContent() {
  return <CommandPaletteLauncher cssText={cssText} />
}
