/** Row ids are long random numbers; people get the date and the last digits. */
export const receiptNumber = (date: string, id: number) =>
  `${date.replaceAll("-", "")}-${String(id).slice(-5).padStart(5, "0")}`;
