"use client";

import { toast } from "sonner";

export function FieldError({
  id,
  message,
}: {
  id: string;
  message?: string | null;
}) {
  if (!message) return null;

  return (
    <p id={id} className="text-sm text-destructive">
      {message}
    </p>
  );
}

export function invalidFieldProps(errorId: string, message?: string | null) {
  if (!message) return {};

  return {
    "aria-invalid": true as const,
    "aria-describedby": errorId,
  };
}

export function focusField(id: string) {
  requestAnimationFrame(() => {
    requestAnimationFrame(() => {
      document.getElementById(id)?.focus();
    });
  });
}

export function announceFieldErrors(
  fields: { id: string; message?: string | null }[],
) {
  const first = fields.find((field) => field.message);
  if (!first?.message) return false;

  toast.error(first.message);
  focusField(first.id);
  return true;
}
