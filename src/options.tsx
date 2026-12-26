import "@fontsource-variable/geist"
import "./style.css"

import { QueryClientProvider } from "@tanstack/react-query"
import {
  ArrowUpRight,
  Heart,
  LayoutDashboard,
  Layers,
  Mail,
  Sparkles,
  Tv
} from "lucide-react"
import { Fragment, useEffect, useState, type ElementType, type ReactNode } from "react"

import { useColorScheme } from "@/components/panel/hooks/use-color-scheme"
import {
  CONTACT_EMAIL,
  DASHBOARD_URL,
  SUPPORT_URL,
  WEB_URL
} from "@/components/panel/lib/links"
import {
  DEFAULT_SHORTCUT,
  formatShortcut,
  PALETTE_COMMAND
} from "@/components/content/command-palette/keys"
import { Logo } from "@/components/panel/logo"
import { Button } from "@/components/ui/button"
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle
} from "@/components/ui/card"
import { Skeleton } from "@/components/ui/skeleton"
import { installSnapshotSync } from "@/core/snapshot/query-sync"
import { useUser } from "@/hooks/useQuery/useUser"
import { queryClient } from "@/hooks/utils/queryClient"
import { extensionApi, getBrowserType } from "@/lib/browser-compat"
import { t, tParts, type MessageKey } from "@/lib/i18n"

installSnapshotSync(queryClient)

const FEATURES: { icon: ElementType<{ className?: string }>; title: MessageKey; text: MessageKey }[] = [
  { icon: Layers, title: "optionsFeatureOrganizeTitle", text: "optionsFeatureOrganizeText" },
  { icon: Tv, title: "optionsFeatureYoutubeTitle", text: "optionsFeatureYoutubeText" },
  { icon: Sparkles, title: "optionsFeatureUpdatesTitle", text: "optionsFeatureUpdatesText" },
  { icon: Heart, title: "optionsFeatureOpenSourceTitle", text: "optionsFeatureOpenSourceText" }
]

const KBD_CLASS = "rounded border bg-muted px-1.5 py-0.5 font-sans text-xs font-medium"

function AccountCard() {
  const { userData, loading } = useUser()

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("optionsAccount")}</CardTitle>
        <CardDescription>{t("optionsAccountDescription")}</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-wrap items-center justify-between gap-3">
        {loading ? (
          <Skeleton className="h-4 w-48" />
        ) : userData?.email ? (
          <p className="min-w-0 text-sm">
            {tParts("optionsSignedInAs", [
              <span className="font-medium break-all">{userData.email}</span>
            ]).map((part, i) => (
              <Fragment key={i}>{part}</Fragment>
            ))}
          </p>
        ) : (
          <p className="text-sm text-muted-foreground">{t("optionsNotSignedIn")}</p>
        )}
        <Button asChild size="sm" variant={userData?.email ? "outline" : "default"}>
          <a href={DASHBOARD_URL} target="_blank" rel="noopener noreferrer">
            <LayoutDashboard />
            {userData?.email ? t("optionsManageSubscriptions") : t("commonSignInToNestfeed")}
          </a>
        </Button>
      </CardContent>
    </Card>
  )
}

/** Shows the command palette shortcut and where to change it. */
function ShortcutsCard() {
  const [shortcut, setShortcut] = useState<string | null>(null)
  const browser = getBrowserType()

  useEffect(() => {
    Promise.resolve(extensionApi()?.commands?.getAll?.())
      .then((commands: { name?: string; shortcut?: string }[] | undefined) => {
        const command = commands?.find((c) => c.name === PALETTE_COMMAND)
        setShortcut(command ? command.shortcut ?? "" : DEFAULT_SHORTCUT)
      })
      .catch(() => setShortcut(DEFAULT_SHORTCUT))
  }, [])

  const openSettings = () => {
    if (browser === "chrome") chrome.tabs?.create?.({ url: "chrome://extensions/shortcuts" })
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>{t("optionsShortcuts")}</CardTitle>
        <CardDescription>
          {tParts("optionsShortcutDescription", [
            <kbd className={KBD_CLASS}>
              {shortcut === null ? "…" : shortcut ? formatShortcut(shortcut) : t("optionsShortcutUnset")}
            </kbd>,
            <kbd className={KBD_CLASS}>G</kbd>
          ]).map((part, i) => (
            <Fragment key={i}>{part}</Fragment>
          ))}
        </CardDescription>
      </CardHeader>
      <CardContent className="text-sm text-muted-foreground">
        {browser === "chrome" ? (
          <Button size="sm" variant="outline" onClick={openSettings}>
            {t("optionsChangeShortcut")}
          </Button>
        ) : browser === "firefox" ? (
          <p>{t("optionsChangeShortcutFirefox")}</p>
        ) : (
          <p>{t("optionsChangeShortcutOther")}</p>
        )}
      </CardContent>
    </Card>
  )
}

function LinkRow({
  href,
  icon: Icon,
  children
}: {
  href: string
  icon: ElementType<{ className?: string }>
  children: ReactNode
}) {
  return (
    <a
      href={href}
      target={href.startsWith("mailto:") ? undefined : "_blank"}
      rel="noopener noreferrer"
      className="group flex items-center gap-3 px-5 py-3 text-sm outline-none transition-colors hover:bg-accent/40 focus-visible:bg-accent/40">
      <span className="grid size-8 place-items-center rounded-md border bg-background text-muted-foreground">
        <Icon className="size-4" />
      </span>
      <span className="flex-1 font-medium">{children}</span>
      <ArrowUpRight className="size-4 text-muted-foreground/60 transition-transform group-hover:-translate-y-0.5 group-hover:translate-x-0.5" />
    </a>
  )
}

function Options() {
  useColorScheme()

  return (
    <div className="min-h-screen bg-background">
      <header className="border-b">
        <div className="mx-auto flex h-14 max-w-2xl items-center justify-between px-6">
          <a
            href={WEB_URL}
            target="_blank"
            rel="noopener noreferrer"
            className="rounded-md outline-none focus-visible:ring-2 focus-visible:ring-ring/50">
            <Logo />
          </a>
          <Button asChild size="sm" variant="ghost">
            <a href={SUPPORT_URL} target="_blank" rel="noopener noreferrer">
              <Heart />
              {t("optionsSupport")}
            </a>
          </Button>
        </div>
      </header>

      <main className="mx-auto grid max-w-2xl gap-6 px-6 py-10">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Nestfeed</h1>
          <p className="text-sm text-muted-foreground">{t("optionsIntro")}</p>
        </div>

        <AccountCard />

        <ShortcutsCard />

        <Card>
          <CardHeader>
            <CardTitle>{t("optionsFeatures")}</CardTitle>
          </CardHeader>
          <CardContent>
            <ul className="grid gap-4 sm:grid-cols-2">
              {FEATURES.map(({ icon: Icon, title, text }) => (
                <li key={title} className="flex gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-md border bg-background text-primary">
                    <Icon className="size-4" />
                  </span>
                  <div>
                    <p className="text-sm font-medium">{t(title)}</p>
                    <p className="text-sm text-muted-foreground">{t(text)}</p>
                  </div>
                </li>
              ))}
            </ul>
          </CardContent>
        </Card>

        <Card className="overflow-hidden">
          <CardHeader className="pb-3">
            <CardTitle>{t("optionsHelp")}</CardTitle>
          </CardHeader>
          <div className="divide-y border-t">
            <LinkRow href={SUPPORT_URL} icon={Heart}>
              {t("optionsSupportKofi")}
            </LinkRow>
            <LinkRow href={`mailto:${CONTACT_EMAIL}`} icon={Mail}>
              {t("optionsContactSupport")}
            </LinkRow>
          </div>
        </Card>
      </main>
    </div>
  )
}

export default function OptionsPage() {
  return (
    <QueryClientProvider client={queryClient}>
      <Options />
    </QueryClientProvider>
  )
}
