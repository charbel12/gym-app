"use client";

import { FormDialog } from "@/components/form-dialog";

/** Ask before an action that is easy to press by mistake. */
export function ConfirmDialog<Result>({
  trigger,
  label,
  title,
  confirm,
  action,
  fields,
  success,
  children,
}: {
  trigger: React.ReactNode;
  label: string;
  title: string;
  confirm: string;
  action: (formData: FormData) => Promise<Result>;
  fields: Record<string, string>;
  success: string;
  children: React.ReactNode;
}) {
  return (
    <FormDialog
      trigger={trigger}
      triggerProps={{ size: "sm", variant: "secondary", "aria-label": label }}
      title={title}
      submit={confirm}
      action={action}
      success={success}
    >
      {Object.entries(fields).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <p className="text-subtle">{children}</p>
    </FormDialog>
  );
}
