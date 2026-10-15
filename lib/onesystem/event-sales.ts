export type EventSalesType = "Catering" | "Gift Box" | "Full Moon" | "Supply";
export type EventCustomerSource = "Atlas" | "Atlantis";

export type EventSaleRow = {
  id: string;
  date: string;
  type: EventSalesType;
  amount: number;
  customerSource: EventCustomerSource;
};

export const EVENT_SALES_STORAGE_KEY = "atlas-maison-event-sales";
export const eventSalesTypes: EventSalesType[] = ["Catering", "Gift Box", "Full Moon", "Supply"];
export const eventCustomerSources: EventCustomerSource[] = ["Atlantis", "Atlas"];

export function todayIso() {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kuala_Lumpur" });
}

export function makeEventSalesId() {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return `event-sales-${crypto.randomUUID().slice(0, 8)}`;
  }

  return `event-sales-${Date.now().toString(36)}`;
}

export function atlantisEventShare(row: Pick<EventSaleRow, "amount" | "customerSource">) {
  return row.customerSource === "Atlantis" ? row.amount : row.amount / 2;
}

export function atlasEventShare(row: Pick<EventSaleRow, "amount" | "customerSource">) {
  return row.customerSource === "Atlas" ? row.amount / 2 : 0;
}

export function loadLocalEventSales() {
  if (typeof window === "undefined") return [];

  const raw = window.localStorage.getItem(EVENT_SALES_STORAGE_KEY);

  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed as EventSaleRow[] : [];
  } catch {
    return [];
  }
}

export function saveLocalEventSales(rows: EventSaleRow[]) {
  window.localStorage.setItem(EVENT_SALES_STORAGE_KEY, JSON.stringify(rows));
}
