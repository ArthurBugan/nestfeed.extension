import { Loader2, Trash2, TriangleAlert } from "lucide-react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle
} from "@/components/ui/dialog"
import { cn } from "@/lib/utils"
import { t } from "@/lib/i18n"

interface ConfirmDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  onConfirm: () => void
  confirmText?: string
  cancelText?: string
  variant?: "default" | "destructive"
  pending?: boolean
}

/** Confirmation for destructive actions (mirrors nestfeed.app's ConfirmDialog). */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  onConfirm,
  confirmText = t("commonDelete"),
  cancelText = t("commonCancel"),
  variant = "destructive",
  pending = false
}: ConfirmDialogProps) {
  const destructive = variant === "destructive"
  const Icon = destructive ? Trash2 : TriangleAlert

  return (
    <Dialog open={open} onOpenChange={(next) => !pending && onOpenChange(next)}>
      <DialogContent role="alertdialog" hideClose className="max-w-sm gap-5">
        <div className="flex items-start gap-3.5">
          <div
            className={cn(
              "grid size-9 shrink-0 place-items-center rounded-lg border",
              destructive
                ? "border-destructive/30 bg-destructive/10 text-destructive"
                : "bg-muted text-muted-foreground"
            )}>
            <Icon className="size-4" aria-hidden="true" />
          </div>
          <div className="min-w-0 space-y-1.5 pt-0.5">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription className="break-words">
              {description}
            </DialogDescription>
          </div>
        </div>
        <DialogFooter className="flex-row justify-end">
          <Button
            variant="outline"
            size="sm"
            onClick={() => onOpenChange(false)}
            disabled={pending}>
            {cancelText}
          </Button>
          <Button
            variant={destructive ? "destructive" : "default"}
            size="sm"
            onClick={onConfirm}
            disabled={pending}>
            {pending && <Loader2 className="animate-spin" />}
            {confirmText}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
