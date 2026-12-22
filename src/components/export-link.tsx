import { faFileCsv } from "@fortawesome/free-solid-svg-icons";
import { FaIcon } from "@/components/fa-icon";

/** A plain link: the browser downloads what the server streams. */
export function ExportLink({
  kind,
  params = {},
  label = "Export CSV",
}: {
  kind: string;
  params?: Record<string, string | undefined>;
  label?: string;
}) {
  const query = new URLSearchParams(
    Object.entries(params).filter((e): e is [string, string] => Boolean(e[1])),
  ).toString();
  return (
    <a
      href={`/api/export/${kind}${query ? `?${query}` : ""}`}
      download
      className="sc-pressable inline-flex min-h-10 items-center gap-2 rounded-lg border border-line bg-surface px-3 text-sm font-medium hover:border-ink max-sm:min-h-11"
    >
      <FaIcon icon={faFileCsv} />
      {label}
    </a>
  );
}
