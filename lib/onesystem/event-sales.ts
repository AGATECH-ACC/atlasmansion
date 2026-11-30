export type EventSalesType = "Catering" | "Gift Box" | "Full Moon" | "Supply";
export type EventCustomerSource = "Atlas" | "Atlantis";

export type EventSaleRow = {
  id: string;
  remote?: boolean;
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

/** Promote unsynced browser records once, using their stable legacy identity. */
export async function loadRemoteEventSales() {
  const { createBrowserSupabaseClient } = await import("@/lib/supabase/browser");
  const client=createBrowserSupabaseClient();if(!client)throw new Error("Event Sales is not connected. Sign in and try again.");
  const local=loadLocalEventSales().filter(row=>!row.remote);
  if(local.length) {
    const {error}=await client.from('event_sales').upsert(local.map(r=>({legacy_id:r.id,date:r.date,type:r.type,amount:r.amount,customer_source:r.customerSource})),{onConflict:'legacy_id',ignoreDuplicates:true});
    if(error)throw new Error(`Local Event Sales could not sync: ${error.message}`);
  }
  const rows:EventSaleRow[]=[];
  for(let from=0;;from+=500){
    const {data,error}=await client.from('event_sales').select('*').order('date',{ascending:false}).order('id').range(from,from+499);
    if(error)throw new Error(error.message);
    rows.push(...(data??[]).map(r=>({id:r.id,date:r.date,type:r.type as EventSalesType,amount:Number(r.amount),customerSource:r.customer_source as EventCustomerSource,remote:true})));
    if(!data||data.length<500)break;
  }
  saveLocalEventSales(rows);return rows;
}
export async function insertRemoteEventSale(row:EventSaleRow) {
  const {createBrowserSupabaseClient}=await import('@/lib/supabase/browser');
  const client=createBrowserSupabaseClient();if(!client)throw new Error('Event Sales is not connected.');
  const {error}=await client.from('event_sales').insert({legacy_id:row.id,date:row.date,type:row.type,amount:row.amount,customer_source:row.customerSource});
  if(error)throw new Error(error.message);
}
export async function deleteRemoteEventSale(row:EventSaleRow) {
  const {createBrowserSupabaseClient}=await import('@/lib/supabase/browser');
  const client=createBrowserSupabaseClient();if(!client)throw new Error('Event Sales is not connected.');
  const {error}=await client.from('event_sales').delete().eq('id',row.id).select('id').single();
  if(error)throw new Error(error.message);
}
