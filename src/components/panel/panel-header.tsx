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
              New group
            </Button>
          </TooltipTrigger>
          <TooltipContent>Opens nestfeed.app</TooltipContent>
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
          aria-label={`Account menu for ${user.email}`}>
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
          Open dashboard
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={openOptionsPage}>
          <Settings />
          Extension options
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => openExternal(SUPPORT_URL)}>
          <Heart />
          Support Nestfeed
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          disabled={signOut.isPending}
          onSelect={(event) => {
            event.preventDefault()
            signOut.mutate(undefined, {
              onError: (error) =>
                toast.error("Couldn't sign out", {
                  description: getErrorMessage(error, "Please try again.")
                })
            })
          }}>
          {signOut.isPending ? <Loader2 className="animate-spin" /> : <LogOut />}
          Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
