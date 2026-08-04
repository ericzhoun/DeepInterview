"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { SessionSummarySchema, SessionViewSchema, type SessionSummary, type SessionView } from "@/lib/session";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const EXAMPLE = `Interviewer: Tell me about a difficult technical problem you solved.
You: Our checkout service was timing out at peak traffic. I traced the issue to synchronous calls, introduced async batching, and reduced p99 latency by 40%.

Interviewer: How do you handle disagreement with a teammate?
You: I first make sure we agree on the goal, then compare options against evidence. On one project we ran a small experiment and used the result to decide.`;

export function ImportTranscriptForm() {
  const router = useRouter();
  const [transcript, setTranscript] = useState("");
  const [role, setRole] = useState("");
  const [company, setCompany] = useState("");
  const [sessions, setSessions] = useState<SessionSummary[]>([]);
  const [selectedSessionId, setSelectedSessionId] = useState("");
  const [selectedSession, setSelectedSession] = useState<SessionView | null>(null);
  const [loadingSessions, setLoadingSessions] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/sessions", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return [];
        const parsed = (await response.json()) as unknown;
        return Array.isArray(parsed)
          ? parsed.flatMap((item) => {
              const result = SessionSummarySchema.safeParse(item);
              return result.success ? [result.data] : [];
            })
          : [];
      })
      .then(setSessions)
      .catch(() => setSessions([]))
      .finally(() => setLoadingSessions(false));
  }, []);

  async function selectSession(sessionId: string) {
    setSelectedSessionId(sessionId);
    setSelectedSession(null);
    if (!sessionId) return;
    const response = await fetch(`/api/session/${encodeURIComponent(sessionId)}`, { cache: "no-store" });
    const parsed = SessionViewSchema.safeParse(await response.json());
    if (!parsed.success || !parsed.data.context) {
      setError("That session has no reusable context yet.");
      return;
    }
    setSelectedSession(parsed.data);
    setRole(parsed.data.context.job.title);
    setCompany(parsed.data.context.job.company_name);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);
    if (transcript.trim().length < 20) {
      setError("Paste the transcript before requesting a report.");
      return;
    }
    setSubmitting(true);
    try {
      const response = await fetch("/api/import-transcript", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          transcript,
          role,
          company,
          ...(selectedSessionId ? { source_session_id: selectedSessionId } : {}),
        }),
      });
      const data = (await response.json()) as { session_id?: string; error?: string; detail?: string };
      if (!response.ok || !data.session_id) {
        throw new Error(data.detail ?? data.error ?? "The transcript could not be scored.");
      }
      router.push(`/report/${encodeURIComponent(data.session_id)}`);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The transcript could not be scored.");
      setSubmitting(false);
    }
  }

  return (
    <form onSubmit={submit} className="mt-16 flex flex-col gap-6">
      <div>
        <h1 className="font-serif text-4xl text-ink">Score a ChatGPT voice interview</h1>
        <p className="mt-3 max-w-2xl text-[15px] leading-relaxed text-muted">
          Paste the transcript from a voice conversation and get the same competency scores,
          language coaching, model answers, strengths, gaps, and next steps as a DeepInterview session.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Reuse a previous interview</CardTitle>
          <CardDescription>
            Select a completed session to bring its job description, CV summary, question plan, and previous analysis into this evaluation.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 pb-6">
          <label className="flex flex-col gap-2 text-[13px] font-medium text-ink">
            Previous session
            <select
              value={selectedSessionId}
              onChange={(event) => void selectSession(event.target.value)}
              disabled={loadingSessions || submitting}
              className="rounded-[10px] border border-line bg-panel px-3.5 py-2.5 text-[14px] text-ink focus:border-accent focus:outline-none"
            >
              <option value="">
                {loadingSessions ? "Loading previous sessions…" : sessions.length ? "Start without previous context" : "No previous sessions found"}
              </option>
              {sessions.map((session) => (
                <option key={session.session_id} value={session.session_id}>
                  {session.company ? `${session.company} · ` : ""}{session.role} · {session.status}
                </option>
              ))}
            </select>
          </label>
          {selectedSession?.context && (
            <div className="grid gap-3 rounded-[10px] border border-line bg-paper p-4 text-[13px] text-ink-soft sm:grid-cols-3">
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-faint">Job description</p>
                <p className="mt-1 line-clamp-4">{selectedSession.context.job.raw_text}</p>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-faint">Resume summary</p>
                <p className="mt-1 line-clamp-4">{selectedSession.context.candidate.summary_120w}</p>
              </div>
              <div>
                <p className="font-mono text-[10px] uppercase tracking-[0.12em] text-faint">Previous analysis</p>
                <p className="mt-1 line-clamp-4">{selectedSession.scorecard?.summary ?? "No scorecard yet."}</p>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Transcript</CardTitle>
          <CardDescription>
            Keep speaker labels such as <code>Interviewer:</code> and <code>You:</code> so each answer can be scored against its question.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-3 pb-6">
          <Textarea
            aria-label="ChatGPT voice transcript"
            rows={16}
            value={transcript}
            onChange={(event) => setTranscript(event.target.value)}
            placeholder={EXAMPLE}
            required
          />
          <button
            type="button"
            className="self-start text-[13px] text-accent hover:underline"
            onClick={() => setTranscript(EXAMPLE)}
          >
            Use an example transcript
          </button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Interview context <span className="font-sans text-sm font-normal text-faint">(optional)</span></CardTitle>
          <CardDescription>These labels appear at the top of the report.</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4 pb-6 sm:grid-cols-2">
          <label className="flex flex-col gap-2 text-[13px] font-medium text-ink">
            Role
            <Input value={role} onChange={(event) => setRole(event.target.value)} placeholder="Senior Backend Engineer" />
          </label>
          <label className="flex flex-col gap-2 text-[13px] font-medium text-ink">
            Company
            <Input value={company} onChange={(event) => setCompany(event.target.value)} placeholder="Acme" />
          </label>
        </CardContent>
      </Card>

      {error && <p className="text-[13px] text-accent" role="alert">{error}</p>}
      <Button type="submit" size="lg" className="self-start" disabled={submitting}>
        {submitting ? "Analyzing transcript…" : "Generate report"}
      </Button>
    </form>
  );
}
