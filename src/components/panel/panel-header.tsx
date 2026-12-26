import {
  Heart,
  LayoutDashboard,
  Loader2,
  LogOut,
  Plus,
  Settings
} from "lucide-react"
import { toast } from "sonner"

import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger
} from "@/components/ui/dropdown-menu"
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger
} from "@/components/ui/tooltip"
import type { User } from "@/hooks/useQuery/useUser"
import { t } from "@/lib/i18n"

import { useSignOut } from "./hooks/use-sign-out"
import { getErrorMessage, getInitials } from "./lib/format"
import {
  DASHBOARD_URL,
  NEW_GROUP_URL,
  openExternal,
  openOptionsPage,
  SUPPORT_URL
} from "./lib/links"
import { Logo } from "./logo"

/** Sticky top bar: brand, primary "new group" action and the account menu. */
export function PanelHeader({ user }: { user: User }) {
  return (
    <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center justify-between gap-2 border-b bg-background/85 px-3 backdrop-blur supports-[backdrop-filter]:bg-background/70">
      <Logo />
      <div className="flex items-center gap-1.5">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button size="sm" onClick={() => openExternal(NEW_GROUP_URL)}>
              <Plus />
              {t("panelNewGroup")}
            </Button>
          </TooltipTrigger>
          <TooltipContent>{t("panelOpensNestfeed")}</TooltipContent>
        </Tooltip>
        <AccountMenu user={user} />
      </div>
    </header>
  )
}

function AccountMenu({ user }: { user: User }) {
  const signOut = useSignOut()
  const initials = getInitials(user.name, user.email)

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          variant="ghost"
          size="icon-sm"
          className="rounded-full"
          aria-label={t("panelAccountMenu", user.email ?? "")}>
          <Avatar className="size-7 border">
            <AvatarFallback className="bg-secondary text-[11px] font-semibold text-secondary-foreground">
              {initials}
            </AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="flex flex-col gap-0.5 text-foreground">
          {user.name && (
            <span className="truncate text-sm font-medium">{user.name}</span>
          )}
          <span className="truncate text-xs font-normal text-muted-foreground">
            {user.email}
          </span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => openExternal(DASHBOARD_URL)}>
          <LayoutDashboard />
          {t("panelOpenDashboard")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={openOptionsPage}>
          <Settings />
          {t("panelExtensionOptions")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => openExternal(SUPPORT_URL)}>
          <Heart />
          {t("panelSupportNestfeed")}
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={signOut.isPending}
          onSelect={(event) => {
            event.preventDefault()
            signOut.mutate(undefined, {
              onError: (error) =>
                toast.error(t("panelSignOutError"), {
                  description: getErrorMessage(error, t("commonPleaseTryAgain"))
                })
            })
          }}>
          {signOut.isPending ? <Loader2 className="animate-spin" /> : <LogOut />}
          {t("panelSignOut")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
