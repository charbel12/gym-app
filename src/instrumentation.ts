export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    await import("./instrumentation-node");
  }
}

/** Says which page a server error happened on; Next logs the error itself. */
export function onRequestError(
  error: unknown,
  request: { path: string; method: string },
) {
  const digest =
    error && typeof error === "object" && "digest" in error
      ? String(error.digest)
      : "none";
  // Without the query, which can hold a member's name from a search.
  const page = request.path.split("?")[0];
  console.error(`Request failed: ${request.method} ${page} (code ${digest})`);
}
