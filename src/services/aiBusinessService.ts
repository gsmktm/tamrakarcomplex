import type { SupabaseClient } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";
import type { AiBusinessModule, ReviewStatus } from "@/lib/aiBusiness";

export type BusinessWorkItem = {
  id: string; module: AiBusinessModule; evidence: string; prompt: string; draft: string;
  status: ReviewStatus; created_by: string; created_at: string; reviewed_by: string | null; reviewed_at: string | null;
};
type WorkItemInput = Pick<BusinessWorkItem, "module" | "evidence" | "prompt" | "draft">;
// Local schema extension, scoped to the new table until generated DB types are refreshed.
type AiBusinessDatabase = { public: { Tables: { ai_business_work_items: {
  Row: BusinessWorkItem; Insert: WorkItemInput; Update: { status: "approved" | "rejected" }; Relationships: [];
} }; Views: Record<never, never>; Functions: Record<never, never>; Enums: Record<never, never>; CompositeTypes: Record<never, never> } };
const workspace = supabase as unknown as SupabaseClient<AiBusinessDatabase>;

export async function listBusinessWorkItems() {
  const { data, error } = await workspace.from("ai_business_work_items").select("*").order("created_at", { ascending: false }).limit(50);
  if (error) throw error;
  return data ?? [];
}

export async function saveBusinessWorkItem(input: WorkItemInput) {
  const { data, error } = await workspace.from("ai_business_work_items").insert(input).select("*").single();
  if (error) throw error;
  return data;
}

export async function reviewBusinessWorkItem(id: string, status: "approved" | "rejected") {
  const { data, error } = await workspace.from("ai_business_work_items").update({ status }).eq("id", id).eq("status", "draft").select("*").single();
  if (error) throw error;
  return data;
}

export async function getBusinessSignals() {
  const since = new Date(Date.now() - 30 * 86400000).toISOString();
  const [orders, repairs, leads, stores] = await Promise.all([
    supabase.from("orders").select("id", { count: "exact", head: true }).gte("created_at", since),
    supabase.from("repair_requests").select("id", { count: "exact", head: true }).eq("status", "pending"),
    supabase.from("sell_phone_leads").select("id", { count: "exact", head: true }).eq("status", "new"),
    supabase.from("stores").select("id", { count: "exact", head: true }).eq("subscription_status", "active"),
  ]);
  return [
    { label: "Orders · last 30 days", value: orders.error ? null : orders.count, source: "orders.created_at", href: "/suadmin/orders" },
    { label: "Pending repairs", value: repairs.error ? null : repairs.count, source: "repair_requests.status=pending", href: "/suadmin/repairs" },
    { label: "New sell leads", value: leads.error ? null : leads.count, source: "sell_phone_leads.status=new", href: "/suadmin/leads" },
    { label: "Active store subscriptions", value: stores.error ? null : stores.count, source: "stores.subscription_status=active", href: "/suadmin/billing" },
  ];
}
