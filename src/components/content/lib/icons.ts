import { DEFAULT_GROUP_ICON } from "./constants"

/**
 * Resolves a group icon (an Iconify name such as "lucide:music" or an absolute
 * URL) to an SVG URL. Iconify's `color` parameter only replaces
 * `currentColor`, so monochrome icons follow the theme while multi-colour
 * icons keep their own palette.
 */
export function getIconUrl(icon?: string | null, color?: string) {
  const name = icon?.trim() || DEFAULT_GROUP_ICON
  if (/^https?:\/\//.test(name)) return name

  const url = new URL(`https://api.iconify.design/${name.replace(":", "/")}.svg`)
  if (color) url.searchParams.set("color", color)
  return url.toString()
}

/** Icon colours that match YouTube's primary text in each theme. */
export const iconColor = (dark: boolean) => (dark ? "#f1f1f1" : "#0f0f0f")
