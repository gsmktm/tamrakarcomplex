import { useState } from "react";
import { Link } from "react-router-dom";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Activity, Bot, CircleAlert, Clock, ClipboardCheck, Loader2, Play, RefreshCw, ShieldCheck, Sparkles } from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";

type Agent = {
  agent_key: string; title: string; description: string; route: string;
  enabled: boolean; interval_minutes: number; next_run_at: string;
};
type Run = {
  id: string; agent_key: string; trigger_type: string; status: "completed" | "failed";
  metrics: Record<string, number>; alert_count: number; error_code: string | null;
  finished_at: string; ai_summary: string | null; ai_model: string | null;
  ai_attempted_at: string | null; ai_summary_at: string | null; ai_error_code: string | null;
};
type Review = {
  id: string; latest_run_id: string; agent_key: string; title: string; status: string; alert_count: number;
  updated_at: string; task_id: string | null; review_note: string | null;
};
type Staff = { user_id: string; display_name: string };
type Event = { id: string; agent_key: string | null; action: string; created_at: string };

const formatTime = (value?: string | null) => value
  ? new Date(value).toLocaleString("en-NP", { timeZone: "Asia/Kathmandu", dateStyle: "medium", timeStyle: "short" })
  : "Not run yet";
const metricLabel = (name: string) => name.replace(/_/g, " ").replace(/\b24h\b/g, "24 hours").replace(/\b7d\b/g, "7 days");
const formatNumber = (value: number) => value.toLocaleString("en-NP");
const errorMessage = (error: unknown) => error instanceof Error ? error.message
  : error && typeof error === "object" && "message" in error ? String(error.message)
  : "The request could not be completed.";

async function loadAgents(): Promise<Agent[]> {
  const { data, error } = await supabase.from("ai_ops_agents").select("agent_key,title,description,route,enabled,interval_minutes,next_run_at").order("title");
  if (error) throw error;
  return data ?? [];
}
async function loadRuns(): Promise<Run[]> {
  // History is bounded; latest results are queried separately.
  const { data, error } = await supabase.from("ai_ops_runs").select("id,agent_key,trigger_type,status,metrics,alert_count,error_code,finished_at,ai_summary,ai_model,ai_attempted_at,ai_summary_at,ai_error_code").order("finished_at", { ascending: false }).limit(300);
  if (error) throw error;
  return data ?? [];
}
async function loadLatestRuns(): Promise<Run[]> {
  const { data, error } = await supabase.rpc("ai_ops_latest_runs");
  if (error) throw error;
  return data ?? [];
}

async function loadReviews(): Promise<Review[]> {
  const [pending, history] = await Promise.all([
    supabase.from("ai_ops_reviews").select("id,latest_run_id,agent_key,title,status,alert_count,updated_at,task_id,review_note").eq("status", "pending").order("updated_at", { ascending: false }),
    supabase.from("ai_ops_reviews").select("id,latest_run_id,agent_key,title,status,alert_count,updated_at,task_id,review_note").neq("status", "pending").order("updated_at", { ascending: false }).limit(100),
  ]);
  if (pending.error) throw pending.error;
  if (history.error) throw history.error;
  return [...(pending.data ?? []), ...(history.data ?? [])];
}
async function loadStaff(): Promise<Staff[]> {
  const { data, error } = await supabase.rpc("ai_ops_staff");
  if (error) throw error;
  return data ?? [];
}
async function loadEvents(): Promise<Event[]> {
  const { data, error } = await supabase.from("ai_ops_events").select("id,agent_key,action,created_at").order("created_at", { ascending: false }).limit(100);
  if (error) throw error;
  return data ?? [];
}

function RunDetail({ run }: { run: Run }) {
  if (run.status === "failed") return <p className="text-sm text-destructive">Scan failed (database code {run.error_code || "unknown"}). No alerts were cleared. Check the database schema and retry.</p>;
  return <div className="space-y-3">
    <dl className="grid grid-cols-2 gap-2">
      {Object.entries(run.metrics).map(([key, value]) => <div key={key} className="rounded-md border bg-muted/30 p-2">
        <dt className="text-xs capitalize text-muted-foreground">{metricLabel(key)}</dt>
        <dd className="text-lg font-semibold tabular-nums">{formatNumber(value)}</dd>
      </div>)}
    </dl>
    {run.ai_summary ? <div className="rounded-md border border-primary/20 bg-primary/5 p-3">
      <p className="flex items-center gap-1.5 text-xs font-medium"><Sparkles className="h-3.5 w-3.5"/> AI advisory · {run.ai_model}</p>
      <p className="mt-1 whitespace-pre-wrap text-sm">{run.ai_summary}</p>
    </div> : run.alert_count > 0 && <p className="text-xs text-muted-foreground">{run.ai_error_code ? "AI summary unavailable. Verified counts remain available." : run.ai_attempted_at ? "AI advisory processing or awaiting recovery." : "AI advisory is optional; no summary has been generated for this scan."}</p>}
  </div>;
}

function ReviewItem({ review, agent, staff, busy, onDecide }: {
  review: Review; agent?: Agent; staff: Staff[]; busy: boolean;
  onDecide: (id: string, expectedRunId: string, decision: "approved" | "dismissed", staffId: string | null, note: string) => void;
}) {
  const [assignee, setAssignee] = useState("");
  const [note, setNote] = useState("");
  return <Card>
    <CardHeader className="pb-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <CardTitle className="text-base">{review.title}</CardTitle>
        <Badge variant="outline" className="capitalize">{review.status}</Badge>
      </div>
      <p className="text-sm text-muted-foreground">{formatNumber(review.alert_count)} matching records · {formatTime(review.updated_at)}</p>
    </CardHeader>
    <CardContent className="space-y-3">
      {agent && <Button asChild variant="outline" size="sm"><Link to={agent.route}>Inspect source records</Link></Button>}
      {review.status === "pending" ? <>
        <div className="space-y-1">
          <label className="text-sm font-medium">Assign the follow-up to</label>
          <Select value={assignee} onValueChange={setAssignee} disabled={busy || !staff.length}>
            <SelectTrigger aria-label="Assign staff administrator"><SelectValue placeholder={staff.length ? "Select staff administrator" : "No staff administrators available"} /></SelectTrigger>
            <SelectContent>{staff.map(person => <SelectItem key={person.user_id} value={person.user_id}>{person.display_name}</SelectItem>)}</SelectContent>
          </Select>
        </div>
        <Textarea aria-label="Review note" value={note} onChange={event => setNote(event.target.value)} maxLength={500} placeholder="Review note (required to dismiss)" rows={2} />
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy || !assignee} onClick={() => onDecide(review.id, review.latest_run_id, "approved", assignee, note)}><ClipboardCheck className="mr-2 h-4 w-4"/> Approve &amp; assign task</Button>
          <Button variant="outline" disabled={busy || !note.trim()} onClick={() => onDecide(review.id, review.latest_run_id, "dismissed", null, note)}>Dismiss</Button>
        </div>
        <p className="text-xs text-muted-foreground">Approval creates one internal staff task. It does not modify a listing, price, payment or customer record.</p>
      </> : <>
        {review.task_id && <Button asChild variant="outline" size="sm"><Link to="/suadmin/staff-tasks">Open staff tasks</Link></Button>}
        {review.review_note && <p className="text-sm whitespace-pre-wrap">{review.review_note}</p>}
      </>}
    </CardContent>
  </Card>;
}

export default function AiOperationsCenter() {
  const queryClient = useQueryClient();
  const agentsQuery = useQuery({ queryKey: ["ai-ops", "agents"], queryFn: loadAgents, refetchInterval: 30000 });
  const runsQuery = useQuery({ queryKey: ["ai-ops", "runs"], queryFn: loadRuns, refetchInterval: 30000 });
  const latestQuery = useQuery({ queryKey: ["ai-ops", "latest"], queryFn: loadLatestRuns, refetchInterval: 30000 });
  const reviewsQuery = useQuery({ queryKey: ["ai-ops", "reviews"], queryFn: loadReviews, refetchInterval: 30000 });
  const staffQuery = useQuery({ queryKey: ["ai-ops", "staff"], queryFn: loadStaff });
  const eventsQuery = useQuery({ queryKey: ["ai-ops", "events"], queryFn: loadEvents, refetchInterval: 30000 });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ["ai-ops"] });
  const [filter, setFilter] = useState("all");

  const run = useMutation({
    mutationFn: async (key: string) => {
      const { data, error } = await supabase.rpc("ai_ops_run_now", { p_agent_key: key });
      if (error) throw error;
      const { data: result, error: readError } = await supabase.from("ai_ops_runs").select("status,error_code").eq("id", data).single();
      if (readError) throw readError;
      if (result.status === "failed") throw new Error("Agent scan failed. Database code: " + (result.error_code ?? "unknown"));
    },
    onSuccess: () => toast.success("Agent scan completed"),
    onError: error => toast.error(errorMessage(error)),
    onSettled: refresh,
  });
  const configure = useMutation({
    mutationFn: async ({ key, enabled, interval }: { key: string; enabled: boolean; interval: number }) => {
      const { error } = await supabase.rpc("ai_ops_configure", { p_agent_key: key, p_enabled: enabled, p_interval: interval });
      if (error) throw error;
    },
    onSuccess: () => toast.success("Schedule updated"),
    onError: error => toast.error(errorMessage(error)),
    onSettled: refresh,
  });
  const decide = useMutation({
    mutationFn: async ({ id, expectedRunId, decision, staffId, note }: { id: string; expectedRunId: string; decision: "approved" | "dismissed"; staffId: string | null; note: string }) => {
      const { error } = await supabase.rpc("ai_ops_decide", { p_review_id: id, p_expected_run_id: expectedRunId, p_decision: decision, p_staff_id: staffId, p_note: note });
      if (error) throw error;
    },
    onSuccess: (_, vars) => toast.success(vars.decision === "approved" ? "Internal staff task assigned" : "Review dismissed"),
    onError: error => toast.error(errorMessage(error)),
    onSettled: refresh,
  });

  const agents = agentsQuery.data ?? [];
  const runs = runsQuery.data ?? [];
  const reviews = reviewsQuery.data ?? [];
  const pending = reviews.filter(review => review.status === "pending");
  const latestRuns = new Map<string, Run>();
  (latestQuery.data ?? []).forEach(item => latestRuns.set(item.agent_key, item));
  const alerts = Array.from(latestRuns.values()).filter(item => item.status === "completed" && item.alert_count > 0).length;
  const scheduledRun = runs.find(item => item.trigger_type === "scheduled");
  const failed = Array.from(latestRuns.values()).filter(item => item.status === "failed").length;
  const due = agents.filter(agent => agent.enabled && new Date(agent.next_run_at).getTime() < Date.now() - 30 * 60 * 1000).length;
  const loading = agentsQuery.isPending || runsQuery.isPending || latestQuery.isPending || reviewsQuery.isPending;
  const loadError = agentsQuery.error || runsQuery.error || latestQuery.error || reviewsQuery.error;
  const busy = run.isPending || configure.isPending;
  return <section className="space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold"><Bot className="h-6 w-6 text-primary"/> AI Operations Center</h1>
        <p className="mt-1 text-sm text-muted-foreground">Marketplace monitoring, AI advisories and staff follow-up.</p>
      </div>
      <Button variant="outline" onClick={() => void refresh()}><RefreshCw className="mr-2 h-4 w-4"/> Refresh</Button>
    </header>
    {loading ? <div className="p-8 text-center text-muted-foreground"><Loader2 className="mx-auto mb-2 h-6 w-6 animate-spin"/> Loading operations data…</div>
      : loadError ? <Card className="border-destructive/40"><CardContent className="space-y-3 p-5">
        <p className="font-medium text-destructive">Automation data is unavailable.</p>
        <p className="text-sm">{errorMessage(loadError)}</p>
        <p className="text-sm text-muted-foreground">Confirm the AI Operations migration has been applied and you have Super Admin access.</p>
        <Button onClick={() => void refresh()}>Retry</Button>
      </CardContent></Card> : <>
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          {[{ label: "Enabled agents", value: agents.filter(a => a.enabled).length, icon: Bot }, { label: "Awaiting review", value: pending.length, icon: ClipboardCheck }, { label: "Agents with alerts", value: alerts, icon: CircleAlert }, { label: "Latest scans failed", value: failed, icon: Activity }].map(stat => <Card key={stat.label}><CardContent className="p-4">
            <div className="flex items-center justify-between text-xs text-muted-foreground"><span>{stat.label}</span><stat.icon className="h-4 w-4"/></div>
            <div className="mt-2 text-3xl font-semibold tabular-nums">{stat.value}</div>
          </CardContent></Card>)}
        </div>
        <div className="flex flex-wrap items-center gap-2 rounded-lg border p-3 text-sm">
          <Clock className="h-4 w-4 text-muted-foreground"/> Last observed scheduled scan: <strong>{scheduledRun ? formatTime(scheduledRun.finished_at) : "None"}</strong>
          {due > 0 && <Badge variant="destructive">{due} overdue schedules</Badge>}
          <span className="ml-auto flex items-center gap-1 text-xs text-muted-foreground"><ShieldCheck className="h-4 w-4"/> Read-only commercial data</span>
        </div>
        <Tabs defaultValue="agents">
          <TabsList className="flex h-auto flex-wrap justify-start">
            <TabsTrigger value="agents">Agents</TabsTrigger>
            <TabsTrigger value="reviews">Review queue ({pending.length})</TabsTrigger>
            <TabsTrigger value="history">Run history</TabsTrigger>
            <TabsTrigger value="activity">Activity</TabsTrigger>
          </TabsList>
          <TabsContent value="agents" className="mt-4">
            {!agents.length && <p className="rounded-md border p-5 text-sm text-muted-foreground">No agents are registered. Verify the migration and role.</p>}
            <div className="grid gap-4 xl:grid-cols-2">
              {agents.map(agent => {
                const latest = latestRuns.get(agent.agent_key);
                return <Card key={agent.agent_key}>
                  <CardHeader className="pb-3">
                    <div className="flex items-start justify-between gap-3">
                      <div><CardTitle className="text-base">{agent.title}</CardTitle><p className="mt-1 text-sm text-muted-foreground">{agent.description}</p></div>
                      <Switch checked={agent.enabled} aria-label={"Schedule " + agent.title} disabled={busy} onCheckedChange={enabled => configure.mutate({ key: agent.agent_key, enabled, interval: agent.interval_minutes })}/>
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge variant={!latest ? "outline" : latest.status === "failed" ? "destructive" : latest.alert_count ? "secondary" : "default"}>
                        {!latest ? "Not scanned" : latest.status === "failed" ? "Failed" : latest.alert_count ? formatNumber(latest.alert_count) + " need review" : "Clear"}
                      </Badge>
                      <span className="text-xs text-muted-foreground">{formatTime(latest?.finished_at)}</span>
                    </div>
                    {latest && <RunDetail run={latest}/>}
                    <div className="flex flex-wrap items-center gap-2">
                      <Select value={String(agent.interval_minutes)} disabled={busy} onValueChange={value => configure.mutate({ key: agent.agent_key, enabled: agent.enabled, interval: Number(value) })}>
                        <SelectTrigger className="w-36" aria-label={"Schedule interval for " + agent.title}><SelectValue/></SelectTrigger>
                        <SelectContent><SelectItem value="60">Every hour</SelectItem><SelectItem value="360">Every 6 hours</SelectItem><SelectItem value="1440">Daily</SelectItem></SelectContent>
                      </Select>
                      <Button size="sm" disabled={busy} onClick={() => run.mutate(agent.agent_key)}>{run.isPending && run.variables === agent.agent_key ? <Loader2 className="mr-1 h-4 w-4 animate-spin"/> : <Play className="mr-1 h-4 w-4"/>}Run now</Button>
                      <Button asChild size="sm" variant="ghost"><Link to={agent.route}>Open module</Link></Button>
                    </div>
                    <p className="text-xs text-muted-foreground">{agent.enabled ? "Next due: " + formatTime(agent.next_run_at) : "Scheduled scans paused; manual scans remain available."}</p>
                  </CardContent>
                </Card>;
              })}
            </div>
          </TabsContent>
          <TabsContent value="reviews" className="mt-4 space-y-4">
            {staffQuery.isError && <p className="text-sm text-destructive">Staff list unavailable. Retry before assigning a task.</p>}
            {!pending.length && <p className="rounded-md border p-5 text-sm text-muted-foreground">No pending reviews. Run agents to check outstanding work.</p>}
            <div className="grid gap-4 lg:grid-cols-2">{pending.map(review => <ReviewItem key={review.id} review={review} agent={agents.find(a => a.agent_key === review.agent_key)} staff={staffQuery.data ?? []} busy={decide.isPending} onDecide={(id, expectedRunId, decision, staffId, note) => decide.mutate({ id, expectedRunId, decision, staffId, note })}/>)}</div>
            {reviews.some(review => review.status !== "pending") && <h2 className="font-semibold">Recent decisions</h2>}
            <div className="grid gap-4 lg:grid-cols-2">{reviews.filter(review => review.status !== "pending").map(review => <ReviewItem key={review.id} review={review} agent={agents.find(a => a.agent_key === review.agent_key)} staff={[]} busy={false} onDecide={() => undefined}/>)}</div>
          </TabsContent>
          <TabsContent value="history" className="mt-4 space-y-3">
            <Select value={filter} onValueChange={setFilter}><SelectTrigger className="w-full sm:w-60" aria-label="Filter runs by agent"><SelectValue/></SelectTrigger><SelectContent><SelectItem value="all">All agents</SelectItem>{agents.map(agent => <SelectItem value={agent.agent_key} key={agent.agent_key}>{agent.title}</SelectItem>)}</SelectContent></Select>
            {runs.filter(item => filter === "all" || item.agent_key === filter).length === 0 && <p className="rounded-md border p-5 text-sm text-muted-foreground">No scans recorded for this selection.</p>}
            {runs.filter(item => filter === "all" || item.agent_key === filter).map(item => <details key={item.id} className="rounded-lg border p-3">
              <summary className="cursor-pointer text-sm">{agents.find(a => a.agent_key === item.agent_key)?.title ?? item.agent_key} · {formatTime(item.finished_at)} · {item.trigger_type} · {item.status === "failed" ? "Failed" : formatNumber(item.alert_count) + " alerts"}</summary>
              <div className="mt-3"><RunDetail run={item}/></div>
            </details>)}
          </TabsContent>
          <TabsContent value="activity" className="mt-4 space-y-2">
            {eventsQuery.isError && <p className="text-sm text-destructive">Activity log unavailable.</p>}
            {eventsQuery.data?.length === 0 && <p className="rounded-md border p-5 text-sm text-muted-foreground">No configuration or review decisions logged yet.</p>}
            {(eventsQuery.data ?? []).map(event => <div key={event.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border p-3 text-sm">
              <span>{agents.find(a => a.agent_key === event.agent_key)?.title ?? event.agent_key} · <span className="capitalize">{event.action.replace(/_/g, " ")}</span></span><span className="text-xs text-muted-foreground">{formatTime(event.created_at)}</span>
            </div>)}
          </TabsContent>
        </Tabs>
      </>}
  </section>;
}
