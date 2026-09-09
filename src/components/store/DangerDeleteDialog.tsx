import * as React from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

/**
 * Two-step confirmation for destructive admin actions: the exact name is shown
 * and the admin must type DELETE before the final button becomes available.
 */
export function DangerDeleteDialog({
  open,
  onOpenChange,
  title,
  targetName,
  description,
  confirmLabel = "Delete permanently",
  busy,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  targetName: string;
  description: React.ReactNode;
  confirmLabel?: string;
  busy: boolean;
  onConfirm: () => void;
}) {
  const [typed, setTyped] = React.useState("");

  React.useEffect(() => {
    if (open) setTyped("");
  }, [open]);

  const ready = typed.trim().toUpperCase() === "DELETE" && !busy;

  return (
    <AlertDialog
      open={open}
      onOpenChange={(next) => {
        if (busy) return;
        onOpenChange(next);
      }}
    >
      <AlertDialogContent className="max-w-md">
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription asChild>
            <div className="space-y-2 text-sm text-muted-foreground">
              <p className="rounded-xl bg-accent px-3 py-2 font-medium break-words text-foreground">
                {targetName}
              </p>
              <div>{description}</div>
              <p>
                Type <span className="font-700 text-foreground">DELETE</span> to confirm. This cannot
                be undone.
              </p>
            </div>
          </AlertDialogDescription>
        </AlertDialogHeader>
        <Input
          value={typed}
          onChange={(event) => setTyped(event.target.value)}
          placeholder="DELETE"
          autoComplete="off"
          disabled={busy}
          className="h-11"
        />
        <AlertDialogFooter className="gap-2">
          <Button
            variant="outline"
            className="rounded-full"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Keep it
          </Button>
          <Button
            variant="destructive"
            className="rounded-full"
            disabled={!ready}
            onClick={() => {
              if (!ready) return;
              onConfirm();
            }}
          >
            {busy ? "Deleting…" : confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
