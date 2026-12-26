import { Check, CircleAlert, Link2, Loader2, Search } from "lucide-react"
import { useEffect, useId, useMemo, useState, type FormEvent } from "react"
import { toast } from "sonner"

import { Alert, AlertDescription } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle
} from "@/components/ui/dialog"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { cn } from "@/lib/utils"

import { GroupIcon } from "./group-icon"
import { useActiveTab } from "./hooks/use-active-tab"
import { useAddPage } from "./hooks/use-add-page"
import { getErrorMessage, hostnameOf, normalizeUrl } from "./lib/format"
import { filterGroups, getParentPath, type PanelGroup } from "./lib/group-tree"
import { t } from "@/lib/i18n"

const FILTER_THRESHOLD = 8

interface AddPageDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  groups: PanelGroup[]
  defaultGroupId?: string
}

/** Saves a web page (defaults to the current tab) into one of the groups. */
export function AddPageDialog({
  open,
  onOpenChange,
  groups,
  defaultGroupId
}: AddPageDialogProps) {
  const addPage = useAddPage()
  const activeTab = useActiveTab(open)
  const urlId = useId()
  const groupLabelId = useId()

  const [url, setUrl] = useState("")
  const [touched, setTouched] = useState(false)
  const [groupId, setGroupId] = useState<string | null>(null)
  const [groupFilter, setGroupFilter] = useState("")

  // Reset the form every time the dialog opens.
  useEffect(() => {
    if (!open) return
    setUrl("")
    setTouched(false)
    setGroupFilter("")
    setGroupId(defaultGroupId ?? null)
    addPage.reset()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, defaultGroupId])

  // Prefill with the current tab once it is known, unless the user typed.
  useEffect(() => {
    if (open && activeTab && !touched) setUrl(activeTab.url)
  }, [open, activeTab, touched])

  const normalizedUrl = normalizeUrl(url)
  const urlInvalid = touched && url.trim() !== "" && !normalizedUrl
  const visibleGroups = useMemo(
    () => filterGroups(groups, groupFilter),
    [groups, groupFilter]
  )
  const canSubmit = !!normalizedUrl && !!groupId && !addPage.isPending

  const submit = (event: FormEvent) => {
    event.preventDefault()
    setTouched(true)
    if (!normalizedUrl || !groupId) return
    const groupName = groups.find((g) => g.id === groupId)?.name
    addPage.mutate(
      { url: normalizedUrl, groupId },
      {
        onSuccess: () => {
          toast.success(t("addPageAdded"), {
            description: groupName
              ? t("addPageAddedTo", [hostnameOf(normalizedUrl), groupName])
              : hostnameOf(normalizedUrl)
          })
          onOpenChange(false)
        }
      }
    )
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => !addPage.isPending && onOpenChange(next)}>
      <DialogContent className="max-w-sm gap-5 p-4">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <span className="grid size-7 place-items-center rounded-md border bg-card text-muted-foreground">
              <Link2 className="size-4" aria-hidden="true" />
            </span>
            {t("panelAddPage")}
          </DialogTitle>
          <DialogDescription>
            {t("addPageDescription")}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={submit} className="grid gap-4" noValidate>
          {addPage.isError && (
            <Alert variant="destructive">
              <CircleAlert />
              <AlertDescription>
                {getErrorMessage(addPage.error, t("addPageError"))}
              </AlertDescription>
            </Alert>
          )}

          <div className="grid gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor={urlId}>{t("addPageUrlLabel")}</Label>
              {activeTab && url !== activeTab.url && (
                <Button
                  type="button"
                  variant="link"
                  size="xs"
                  className="h-auto px-0"
                  onClick={() => {
                    setUrl(activeTab.url)
                    setTouched(false)
                  }}>
                  {t("addPageUseCurrentTab")}
                </Button>
              )}
            </div>
            <Input
              id={urlId}
              type="url"
              inputMode="url"
              autoComplete="url"
              value={url}
              onChange={(e) => {
                setUrl(e.target.value)
                setTouched(true)
              }}
              onBlur={() => setTouched(true)}
              placeholder="https://example.com"
              aria-invalid={urlInvalid || undefined}
              aria-describedby={urlInvalid ? `${urlId}-error` : undefined}
              autoFocus={!activeTab}
            />
            {urlInvalid && (
              <p id={`${urlId}-error`} className="text-xs text-destructive">
                {t("addPageInvalidUrl")}
              </p>
            )}
          </div>

          <div className="grid gap-1.5">
            <span id={groupLabelId} className="text-sm font-medium">
              {t("commonGroup")}
            </span>
            {groups.length > FILTER_THRESHOLD && (
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground"
                  aria-hidden="true"
                />
                <Input
                  value={groupFilter}
                  onChange={(e) => setGroupFilter(e.target.value)}
                  placeholder={t("addPageFilterGroups")}
                  aria-label={t("addPageFilterGroups")}
                  className="h-8 pl-8"
                />
              </div>
            )}
            <div
              role="radiogroup"
              aria-labelledby={groupLabelId}
              className="scrollbar-thin max-h-48 overflow-y-auto rounded-lg border bg-card p-1">
              {groups.length === 0 ? (
                <p className="px-2 py-6 text-center text-sm text-muted-foreground">
                  {t("addPageCreateGroupFirst")}
                </p>
              ) : visibleGroups.length === 0 ? (
                <p className="px-2 py-6 text-center text-sm text-muted-foreground">
                  {t("addPageNoGroupsMatch", groupFilter)}
                </p>
              ) : (
                visibleGroups.map((group) => {
                  const selected = group.id === groupId
                  const path = getParentPath(group, groups)
                  return (
                    <button
                      key={group.id}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setGroupId(group.id)}
                      className={cn(
                        "flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-sm outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50",
                        selected
                          ? "bg-primary/10 text-foreground"
                          : "hover:bg-accent/60"
                      )}>
                      <GroupIcon icon={group.icon} size="sm" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate">{group.name}</span>
                        {path && (
                          <span className="block truncate text-xs text-muted-foreground">
                            {path}
                          </span>
                        )}
                      </span>
                      <Check
                        aria-hidden="true"
                        className={cn(
                          "size-4 shrink-0 text-primary transition-opacity",
                          selected ? "opacity-100" : "opacity-0"
                        )}
                      />
                    </button>
                  )
                })
              )}
            </div>
          </div>

          <DialogFooter className="flex-row justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => onOpenChange(false)}
              disabled={addPage.isPending}>
              {t("commonCancel")}
            </Button>
            <Button type="submit" size="sm" disabled={!canSubmit}>
              {addPage.isPending && <Loader2 className="animate-spin" />}
              {addPage.isPending ? t("commonAdding") : t("commonAddToGroup")}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
