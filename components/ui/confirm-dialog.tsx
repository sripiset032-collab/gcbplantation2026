"use client";

import { useState, useTransition } from "react";
import { Modal } from "@/components/ui/modal";
import { Button, FormError } from "@/components/ui/form";
import type { ActionResult } from "@/lib/errors";

export function ConfirmDialog({
  open,
  onClose,
  title,
  message,
  confirmLabel = "ยืนยันการลบ",
  onConfirm,
  onDone,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  message: React.ReactNode;
  confirmLabel?: string;
  onConfirm: () => Promise<ActionResult>;
  onDone?: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function close() {
    setError(null);
    onClose();
  }

  function confirm() {
    setError(null);
    startTransition(async () => {
      const result = await onConfirm();
      if (result.ok) {
        onDone?.();
        onClose();
      } else {
        setError(result.error);
      }
    });
  }

  return (
    <Modal open={open} onClose={close} title={title} size="sm">
      <div className="space-y-4">
        <div className="text-sm text-slate-600">{message}</div>
        <FormError message={error} />
        <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <Button type="button" variant="secondary" onClick={close}>
            ยกเลิก
          </Button>
          <Button type="button" variant="danger" pending={pending} onClick={confirm}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}
