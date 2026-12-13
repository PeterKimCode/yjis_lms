"use client"

import { useState, useTransition } from "react"

import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog"

type ConfirmationProps = {
  action: (formData: FormData) => void | Promise<void>
  label?: string
  message: string
  pendingLabel?: string
  confirmLabel?: string
  title?: string
  warning?: string
}

export function ConfirmDeleteForm({
  entity,
  id,
  returnPath,
  ...props
}: ConfirmationProps & { entity: string; id: string; returnPath: string }) {
  return <ConfirmRemoval {...props} fields={{ entity, id, returnPath }} />
}

export function ConfirmRemoval({
  action,
  fields,
  label = "Delete",
  message,
  pendingLabel = "Deleting...",
  confirmLabel = "Confirm delete",
  title = "Delete this item?",
  warning = "This action can remove data permanently if there are no related records blocking deletion.",
}: ConfirmationProps & { fields: Record<string, string> }) {
  const [open, setOpen] = useState(false)
  const [pending, startTransition] = useTransition()

  function confirm(formData: FormData) {
    if (pending) return
    startTransition(async () => {
      await action(formData)
      setOpen(false)
    })
  }

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!pending) setOpen(next) }}>
      <DialogTrigger asChild>
        <Button size="sm" type="button" variant="destructive">{label}</Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-lg" showCloseButton={false}>
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="whitespace-normal [overflow-wrap:anywhere]">
            {message}
            <span className="mt-2 block text-destructive">{warning}</span>
          </DialogDescription>
        </DialogHeader>
        <form action={confirm} aria-busy={pending} className="flex flex-wrap justify-end gap-2">
          {Object.entries(fields).map(([name, value]) => (
            <input key={name} name={name} type="hidden" value={value} />
          ))}
          <DialogClose asChild>
            <Button disabled={pending} size="sm" type="button" variant="outline">Cancel</Button>
          </DialogClose>
          <Button disabled={pending} size="sm" type="submit" variant="destructive">
            {pending ? pendingLabel : confirmLabel}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
