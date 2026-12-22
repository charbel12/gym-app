"use client";

import { useState, useTransition } from "react";
import { toast } from "@/components/toast";

/**
 * Submit a form to a server action. Using `onSubmit` rather than `action` keeps
 * what was typed when the action reports an error.
 */
export function useAction<Result>(
  action: (formData: FormData) => Promise<Result>,
  {
    success,
    onSuccess,
  }: {
    success: string | ((result: Result) => string);
    onSuccess?: (result: Result) => void;
  },
) {
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  function run(formData: FormData, form?: HTMLFormElement) {
    setError(null);
    startTransition(async () => {
      const result = await action(formData);
      const problem = (result as { error?: string } | undefined)?.error;
      if (problem) {
        setError(problem);
        return;
      }
      toast(typeof success === "string" ? success : success(result));
      form?.reset();
      onSuccess?.(result);
    });
  }

  function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    run(new FormData(event.currentTarget), event.currentTarget);
  }

  return { error, pending, onSubmit, run, clearError: () => setError(null) };
}
