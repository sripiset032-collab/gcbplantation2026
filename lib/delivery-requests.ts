import { createClient } from "@/lib/supabase/server";

/** Step 43: คำขอลบรายการขาย (Plantation staff ขอ → Project manager อนุมัติ) */
export interface DeleteRequest {
  id: string;
  deliveryId: string | null;
  dnNumber: string;
  reason: string;
  status: "pending" | "approved" | "rejected" | "cancelled";
  requestedBy: string | null;
  requesterName: string;
  requestedAt: string;
  decidedAt: string | null;
  decisionNote: string | null;
  snapshot: { date?: string; customer?: string; tons?: number; amount?: number; plant?: string };
}

export interface DeleteRequestData {
  /** false = ยังไม่ได้รัน SQL step 43 */
  ready: boolean;
  pending: DeleteRequest[];
  /** ตัดสินแล้ว 30 วันล่าสุด (ไว้ดูประวัติ) */
  recent: DeleteRequest[];
}

interface Row {
  id: string;
  delivery_id: string | null;
  dn_number: string | null;
  reason: string;
  status: DeleteRequest["status"];
  requested_by: string | null;
  requested_at: string;
  decided_at: string | null;
  decision_note: string | null;
  snapshot: DeleteRequest["snapshot"] | null;
}

export async function loadDeleteRequests(): Promise<DeleteRequestData> {
  const supabase = await createClient();
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const { data, error } = await supabase
    .from("delivery_delete_requests")
    .select("id, delivery_id, dn_number, reason, status, requested_by, requested_at, decided_at, decision_note, snapshot")
    .or(`status.eq.pending,requested_at.gte.${since}`)
    .order("requested_at", { ascending: false })
    .limit(200);
  if (error) return { ready: false, pending: [], recent: [] };

  const rows = (data ?? []) as Row[];
  const ids = [...new Set(rows.map((r) => r.requested_by).filter((x): x is string => Boolean(x)))];
  const names = new Map<string, string>();
  if (ids.length) {
    const { data: people } = await supabase.from("profiles").select("id, full_name").in("id", ids);
    for (const p of (people ?? []) as { id: string; full_name: string }[]) names.set(p.id, p.full_name);
  }
  const list: DeleteRequest[] = rows.map((r) => ({
    id: r.id,
    deliveryId: r.delivery_id,
    dnNumber: r.dn_number ?? "",
    reason: r.reason,
    status: r.status,
    requestedBy: r.requested_by,
    requesterName: (r.requested_by && names.get(r.requested_by)) || "ผู้ใช้",
    requestedAt: r.requested_at,
    decidedAt: r.decided_at,
    decisionNote: r.decision_note,
    snapshot: r.snapshot ?? {},
  }));
  return { ready: true, pending: list.filter((r) => r.status === "pending"), recent: list.filter((r) => r.status !== "pending").slice(0, 20) };
}
