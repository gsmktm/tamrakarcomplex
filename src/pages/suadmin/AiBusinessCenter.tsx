import { useState } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Label } from "@/components/ui/label";
import { useAuth } from "@/hooks/useAuth";
import {
  AI_BUSINESS_ROLES, buildBusinessPrompt, canReview, estimateNetContribution, getRole,
  qualifyPublicLead, validateDraft, MAX_DRAFT_LENGTH, MAX_EVIDENCE_LENGTH,
  type AiBusinessModule,
} from "@/lib/aiBusiness";
import { getBusinessSignals, listBusinessWorkItems, reviewBusinessWorkItem, saveBusinessWorkItem } from "@/services/aiBusinessService";

const npr = (value: number) => new Intl.NumberFormat("en-NP", { style: "currency", currency: "NPR", maximumFractionDigits: 2 }).format(value);
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Operation failed. Check access and database configuration.";

function RevenueCalculator({ onUse }: { onUse: (text: string) => void }) {
  const [values, setValues] = useState({ quantity: "", conversionPercent: "", marginNpr: "", costNpr: "" });
  const fields = [
    ["quantity", "Eligible opportunities", "number"],
    ["conversionPercent", "Estimated conversion (%)", "number"],
    ["marginNpr", "Contribution per conversion (NPR)", "number"],
    ["costNpr", "Incremental campaign cost (NPR)", "number"],
  ] as const;
  let estimate: number | null = null;
  let error = "";
  if (Object.values(values).every((v) => v.trim() !== "")) {
    try {
      estimate = estimateNetContribution({ quantity: Number(values.quantity), conversionPercent: Number(values.conversionPercent), marginNpr: Number(values.marginNpr), costNpr: Number(values.costNpr) });
    } catch (e) { error = errorMessage(e); }
  }
  return <Card>
    <CardHeader><CardTitle>Revenue opportunity calculator</CardTitle><CardDescription>Scenario estimate, not recorded or guaranteed revenue.</CardDescription></CardHeader>
    <CardContent className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2">
        {fields.map(([key, label, type]) => <div key={key} className="space-y-1">
          <Label htmlFor={key}>{label}</Label><Input id={key} type={type} min="0" step={key === "quantity" ? "1" : "any"} value={values[key]} onChange={(e) => setValues({ ...values, [key]: e.target.value })} />
        </div>)}
      </div>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {estimate !== null && <div className="rounded-lg border bg-muted/30 p-4">
        <p className="text-sm text-muted-foreground">Estimated net contribution</p>
        <p className="text-2xl font-bold">{npr(estimate)}</p>
        <Button type="button" variant="outline" className="mt-3" onClick={() => onUse("Revenue scenario (assumptions, not actuals): " + JSON.stringify(values) + "; estimated net contribution NPR " + estimate)}>Add scenario to brief</Button>
      </div>}
    </CardContent>
  </Card>;
}

function LeadQualifier({ onUse }: { onUse: (text: string) => void }) {
  const [lead, setLead] = useState({ url: "", date: "", painPoint: "", explicitIntent: false, serviceFit: false, urgency: false });
  const [result, setResult] = useState<ReturnType<typeof qualifyPublicLead> | null>(null);
  const [error, setError] = useState("");
  function update<K extends keyof typeof lead>(key: K, value: (typeof lead)[K]) {
    setLead((previous) => ({ ...previous, [key]: value }));
    setResult(null); setError("");
  }
  return <Card>
    <CardHeader><CardTitle>Public lead qualification</CardTitle><CardDescription>Review a real public source first. Scoring does not verify a source or grant contact consent.</CardDescription></CardHeader>
    <CardContent className="space-y-3">
      <Label htmlFor="lead-url">Public source URL</Label><Input id="lead-url" value={lead.url} onChange={(e) => update("url", e.target.value)} placeholder="https://…" type="url" />
      <Label htmlFor="lead-date">Publication date (UTC)</Label><Input id="lead-date" value={lead.date} onChange={(e) => update("date", e.target.value)} type="date" />
      <Label htmlFor="lead-pain">Exact pain point (remove identifiers)</Label><Textarea id="lead-pain" maxLength={2000} value={lead.painPoint} onChange={(e) => update("painPoint", e.target.value)} />
      {([["explicitIntent", "Explicit buying or service intent"], ["serviceFit", "Tamrakar Complex can address the need"], ["urgency", "Time-sensitive request"]] as const).map(([key, label]) =>
        <label key={key} className="flex items-start gap-2 text-sm"><input type="checkbox" checked={lead[key]} onChange={(e) => update(key, e.target.checked)} />{label}</label>)}
      <Button type="button" variant="outline" onClick={() => { try { setResult(qualifyPublicLead(lead)); setError(""); } catch (e) { setError(errorMessage(e)); setResult(null); } }}>Score lead</Button>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {result && <div className="rounded-lg border p-3 space-y-2">
        <p className="font-semibold">{result.score}/100 · {result.qualified ? "Potentially qualified" : "Not qualified"}</p>
        <p className="text-sm text-muted-foreground">{result.verification}</p>
        <Button type="button" variant="outline" disabled={!result.qualified} onClick={() => onUse("Candidate, not independently verified: " + JSON.stringify({ ...lead, score: result.score }))}>Add candidate to brief</Button>
      </div>}
    </CardContent>
  </Card>;
}

export default function AiBusinessCenter() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [module, setModule] = useState<AiBusinessModule>("revenue");
  const [evidence, setEvidence] = useState("");
  const [draft, setDraft] = useState("");
  const [includeSignals, setIncludeSignals] = useState(false);
  const [redacted, setRedacted] = useState(false);
  const [filter, setFilter] = useState<"all" | "draft" | "approved" | "rejected">("all");
  const role = getRole(module);
  const queueKey = ["ai-business-work-items", user?.id];
  const signals = useQuery({ queryKey: ["ai-business-signals", user?.id], queryFn: getBusinessSignals, enabled: !!user?.id, retry: 1 });
  const queue = useQuery({ queryKey: queueKey, queryFn: listBusinessWorkItems, enabled: !!user?.id, retry: 1 });
  const [selectedReview, setSelectedReview] = useState<string | null>(null);

  const aggregateContext = includeSignals ? (signals.data ?? []).map((signal) => signal.label + ": " + (signal.value ?? "Unavailable") + " [" + signal.source + "]").join("\n") : "";
  let prompt = "";
  if (evidence.trim()) {
    try { prompt = buildBusinessPrompt(module, evidence, aggregateContext); } catch { /* validation displayed on save */ }
  }

  const save = useMutation({
    mutationFn: async () => {
      validateDraft(evidence, draft);
      if (!redacted || !prompt) throw new Error("Confirm redaction and provide a valid brief.");
      return saveBusinessWorkItem({ module, evidence: evidence.trim(), prompt, draft: draft.trim() });
    },
    onSuccess: () => {
      setEvidence(""); setDraft(""); setRedacted(false); setIncludeSignals(false);
      void queryClient.invalidateQueries({ queryKey: queueKey });
      toast.success("Draft saved for human review.");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const review = useMutation({
    mutationFn: ({ id, status }: { id: string; status: "approved" | "rejected" }) => reviewBusinessWorkItem(id, status),
    onSuccess: () => { setSelectedReview(null); void queryClient.invalidateQueries({ queryKey: queueKey }); toast.success("Review recorded. No external action was taken."); },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const appendEvidence = (text: string) => {
    if (save.isPending) return;
    const updated = evidence ? evidence + "\n\n" + text : text;
    if (updated.length > MAX_EVIDENCE_LENGTH) { toast.error("Brief would exceed 16,000 characters."); return; }
    setEvidence(updated); setRedacted(false);
  };
  const changeModule = (id: AiBusinessModule) => {
    if (id === module || save.isPending) return;
    if ((evidence.trim() || draft.trim()) && !window.confirm("Discard the unsaved brief and draft when moving to another module?")) return;
    setModule(id); setEvidence(""); setDraft(""); setRedacted(false);
  };
  const copyPrompt = async () => {
    try { await navigator.clipboard.writeText(prompt); toast.success("Prompt copied. Run it in an approved AI tool."); }
    catch { toast.error("Clipboard unavailable; select and copy the prompt manually."); }
  };

  return <div className="space-y-6">
    <header className="flex flex-wrap items-start justify-between gap-4">
      <div><h1 className="text-2xl font-bold tracking-tight">AI Business Center</h1>
        <p className="mt-1 max-w-2xl text-sm text-muted-foreground">Eight marketplace workflows, read-only operating signals and Super Admin review. Use an approved external AI tool to generate drafts; no automatic research, API billing or sending is enabled.</p></div>
      <Badge variant="secondary">Human approval required</Badge>
    </header>
    <section aria-label="Live operating signals" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {signals.data?.map((signal) => <Link key={signal.label} to={signal.href}><Card className="h-full"><CardContent className="pt-5">
        <p className="text-sm text-muted-foreground">{signal.label}</p><p className="mt-2 text-2xl font-bold">{signal.value ?? "Unavailable"}</p>
        <p className="mt-1 text-xs text-muted-foreground break-all">{signal.source}</p></CardContent></Card></Link>)}
      {signals.isLoading && <p role="status">Loading platform signals…</p>}
      {signals.isError && <p role="alert" className="text-sm text-destructive">Platform signals could not be loaded. Missing values are not zero. <Button variant="link" onClick={() => void signals.refetch()}>Retry</Button></p>}
    </section>
    <section className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4" aria-label="AI specialist modules">
      {AI_BUSINESS_ROLES.map((item) => <button type="button" key={item.id} aria-pressed={module === item.id} onClick={() => changeModule(item.id)} disabled={save.isPending}
        className={"rounded-lg border p-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring " + (module === item.id ? "border-primary bg-primary/10" : "bg-card")}>
        <span className="font-semibold">{item.title}</span><span className="mt-1 block text-xs text-muted-foreground">{item.mission}</span>
      </button>)}
    </section>
    <section className="grid items-start gap-4 xl:grid-cols-2">
      <Card>
        <CardHeader><CardTitle>{role.title}</CardTitle><CardDescription>{role.input}</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          <p className="text-sm"><strong>Output:</strong> {role.output}</p>
          <Button asChild variant="outline" size="sm"><Link to={role.route}>Open existing marketplace workflow</Link></Button>
          <div className="space-y-2"><Label htmlFor="business-evidence">Redacted evidence / task brief</Label>
            <Textarea id="business-evidence" rows={7} maxLength={MAX_EVIDENCE_LENGTH} disabled={save.isPending} value={evidence} onChange={(e) => { setEvidence(e.target.value); setRedacted(false); }} placeholder="Paste dates, factual excerpts, public URLs or an anonymized task brief. No personal contact details, credentials or IMEI." />
            <p className="text-xs text-muted-foreground">{evidence.length.toLocaleString()} / {MAX_EVIDENCE_LENGTH.toLocaleString()}</p>
          </div>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={includeSignals} disabled={save.isPending || !signals.data} onChange={(e) => { setIncludeSignals(e.target.checked); setRedacted(false); }} /> Include current aggregate counts (no individual records)</label>
          <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={redacted} disabled={save.isPending} onChange={(e) => setRedacted(e.target.checked)} /> I removed sensitive data from the brief and draft and am authorized to use the remaining evidence.</label>
          <Label htmlFor="business-prompt">Prepared agent instructions</Label><Textarea id="business-prompt" readOnly value={prompt} rows={8} placeholder="Add evidence to prepare the instructions." />
          <Button type="button" variant="outline" disabled={!prompt || !redacted || save.isPending} onClick={() => void copyPrompt()}>Copy instructions</Button>
          <p className="text-xs text-muted-foreground">Review the prepared instructions and run them in an approved AI tool. Paste the redacted output in the adjacent draft field.</p>
        </CardContent>
      </Card>
      <div className="space-y-4">
        {module === "revenue" && <RevenueCalculator onUse={appendEvidence} />}
        {module === "customers" && <LeadQualifier onUse={appendEvidence} />}
        <Card>
          <CardHeader><CardTitle>Prepare review draft</CardTitle><CardDescription>{role.checks}</CardDescription></CardHeader>
          <CardContent className="space-y-3">
            <Label htmlFor="business-draft">AI output or manually written draft</Label><Textarea id="business-draft" rows={9} maxLength={MAX_DRAFT_LENGTH} disabled={save.isPending} value={draft} onChange={(e) => { setDraft(e.target.value); setRedacted(false); }} placeholder="Paste the result here. It is not automatically verified." />
            <p className="text-xs text-muted-foreground">{draft.length.toLocaleString()} / {MAX_DRAFT_LENGTH.toLocaleString()}</p>
            <Button type="button" disabled={save.isPending || !prompt || !draft.trim() || !redacted} onClick={() => save.mutate()}>{save.isPending ? "Saving…" : "Save draft for review"}</Button>
            <p className="text-xs text-muted-foreground">Saving and reviewing do not publish posts, contact prospects, change inventory or execute financial actions.</p>
          </CardContent>
        </Card>
      </div>
    </section>
    <Card>
      <CardHeader><div className="flex flex-wrap justify-between gap-3"><div><CardTitle>Review queue</CardTitle><CardDescription>Latest 50 work items · decisions are final, review only.</CardDescription></div>
        <Button variant="outline" size="sm" onClick={() => void queue.refetch()}>Refresh</Button></div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="flex flex-wrap gap-2">{(["all", "draft", "approved", "rejected"] as const).map((value) => <Button key={value} variant={filter === value ? "default" : "outline"} size="sm" onClick={() => setFilter(value)}>{value === "draft" ? "Pending review" : value.charAt(0).toUpperCase() + value.slice(1)}</Button>)}</div>
        {queue.isLoading && <p role="status">Loading drafts…</p>}
        {queue.isError && <p role="alert" className="text-sm text-destructive">Review queue unavailable. Confirm the database migration is applied and your Super Admin access is valid.</p>}
        {queue.isSuccess && !queue.data?.filter((item) => filter === "all" || item.status === filter).length && <p className="text-sm text-muted-foreground">No matching drafts in the latest 50 items.</p>}
        {queue.data?.filter((item) => filter === "all" || item.status === filter).map((item) => <article key={item.id} className="space-y-3 rounded-lg border p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold">{getRole(item.module).title}</h3><p className="text-xs text-muted-foreground">{new Date(item.created_at).toLocaleString()} · {item.id.slice(0, 8)}</p></div><Badge variant={item.status === "rejected" ? "destructive" : "secondary"}>{item.status}</Badge></div>
          <details className="text-sm"><summary className="cursor-pointer font-medium">Review evidence and prepared instructions</summary><pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap break-words rounded bg-muted p-3 text-xs">{item.evidence + "\n\n" + item.prompt}</pre></details>
          <div className="max-h-80 overflow-auto whitespace-pre-wrap break-words rounded bg-muted/40 p-3 text-sm">{item.draft}</div>
          {item.reviewed_at && <p className="text-xs text-muted-foreground">Reviewed {new Date(item.reviewed_at).toLocaleString()}</p>}
          {canReview(item.status) && <div className="space-y-2">
            <label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={selectedReview === item.id} onChange={(e) => setSelectedReview(e.target.checked ? item.id : null)} /> I have checked the evidence, accuracy and privacy of this draft.</label>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" disabled={review.isPending || selectedReview !== item.id} onClick={() => review.mutate({ id: item.id, status: "approved" })}>Approve draft</Button>
              <Button size="sm" variant="outline" disabled={review.isPending || selectedReview !== item.id} onClick={() => review.mutate({ id: item.id, status: "rejected" })}>Reject draft</Button>
            </div>
          </div>}
        </article>)}
      </CardContent>
    </Card>
  </div>;
}
