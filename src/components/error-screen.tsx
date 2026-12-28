"use client";

import { useEffect } from "react";

/** Shown instead of a broken page. The code is also in the app's log. */
export function ErrorScreen({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const digest =
    error && typeof error === "object" && "digest" in error
      ? String(error.digest)
      : null;

  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div role="alert" className="mx-auto max-w-md p-8 text-center">
      <h1 className="text-lg font-semibold">This page could not be shown</h1>
      <p className="mt-2 text-sm text-subtle">
        Your saved records are not affected by this message. Try again, and if it
        keeps happening, send the error log from Settings.
      </p>
      {digest ? <p className="mt-2 text-xs text-subtle">Code {digest}</p> : null}
      <button
        type="button"
        onClick={() => retry()}
        className="mt-4 rounded-lg border px-4 py-2 text-sm"
      >
        Try again
      </button>
    </div>
  );
}
