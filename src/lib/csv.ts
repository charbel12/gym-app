/**
 * One CSV field. Text that a spreadsheet would run as a formula is quoted with
 * an apostrophe; numbers are passed as numbers and left alone.
 */
export function csvCell(value: string | number | null | undefined) {
  if (value === null || value === undefined) return "";
  let text = String(value);
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

export const csvRow = (cells: (string | number | null | undefined)[]) =>
  `${cells.map(csvCell).join(",")}\r\n`;

/** Lets Excel read Arabic as UTF-8. */
export const CSV_BOM = "\uFEFF";
