import { extensionApi, getBrowserType, type BrowserType } from "@/lib/browser-compat"

/** External destinations used by the extension pages. */
export const WEB_URL = "https://nestfeed.app"
export const DASHBOARD_URL = `${WEB_URL}/dashboard/groups`
export const NEW_GROUP_URL = `${DASHBOARD_URL}/new`
export const REGISTER_URL = `${WEB_URL}/register`
export const FORGOT_PASSWORD_URL = `${WEB_URL}/forgot-password`
export const SUPPORT_URL = "https://ko-fi.com/scriptingarthur"
export const CONTACT_EMAIL = "admin@nestfeed.app"

export const groupDashboardUrl = (groupId: string) =>
  `${DASHBOARD_URL}/${encodeURIComponent(groupId)}`

export { getBrowserType, type BrowserType }

export type SocialProvider = "google" | "discord"

/** OAuth entry point on the API; `origin` tells it which store build asked. */
export function socialAuthUrl(provider: SocialProvider) {
  const apiUrl = process.env.PLASMO_PUBLIC_GROUPIFY_URL
  return `${apiUrl}/auth/${provider}?origin=${getBrowserType()}`
}

export function openExternal(url: string) {
  window.open(url, "_blank", "noopener,noreferrer")
}

/** Opens the extension options page, falling back to a new tab. */
export function openOptionsPage() {
  const api = extensionApi()
  if (api?.runtime?.openOptionsPage) {
    Promise.resolve(api.runtime.openOptionsPage()).catch(() => openExternal("/options.html"))
    return
  }
  openExternal("/options.html")
}
