import Link from "next/link";
import { RefreshCw, ArrowRight } from "lucide-react";
import { Eyebrow } from "@/components/ui/eyebrow";
import { Badge } from "@/components/ui/badge";
import { buttonClasses } from "@/components/ui/button";
import { LanguageToggle } from "@/components/language-toggle";
import type { StudyModule } from "@deepinterview/shared";
import { serverEnv } from "@/lib/env";
import { SessionViewSchema, type SessionView } from "@/lib/session";
import { SAMPLE_SCORECARD } from "@/lib/sample-scorecard";
import { SAMPLE_STUDY_PLAN } from "@/lib/sample-mastery";
import { StudyPlan } from "@/components/prep/study-plan";
import { GroundedChat } from "@/components/prep/grounded-chat";
import { Flashcards } from "@/components/prep/flashcards";
import { MasteryGraphView } from "@/components/prep/mastery-graph";
import { SocraticCta } from "@/components/prep/socratic-cta";

// Reads server-only config (`isSupabaseConfigured()`) and the per-request user;
// must not be statically prerendered.
export const dynamic = "force-dynamic";

/**
 * Fetch a session's persisted read model from the agent API. Returns null on
 * any miss so a real-session page can show an explicit unavailable state.
 */
async function loadSession(id: string): Promise<SessionView | null> {
  try {
    const res = await fetch(
      `${serverEnv.agentApiUrl}/api/session/${encodeURIComponent(id)}`,
      { cache: "no-store", signal: AbortSignal.timeout(15_000) },
    );
    if (!res.ok) return null;
    const parsed = SessionViewSchema.safeParse(await res.json());
    if (!parsed.success) return null;
    return parsed.data;
  } catch {
    return null;
  }
}

/**
 * Prep Coach (WP-4). The closed-loop study surface: it turns the last
 * interview's `weak_competencies` into an ordered study plan, a grounded RAG
 * chat, a spaced-repetition deck, a mastery graph, and a voice Socratic mode -
 * then loops the learner back into a new mock.
 *
 * Server shell: auth-gates only when Supabase is configured (offline it
 * proceeds), then composes the client islands. The report's "Coach me" CTA
 * links here with `?session=`, so the plan is built from THAT interview's real
 * scorecard; sample data is used only when there is no session query parameter.
 */
export default async function PrepPage({
  searchParams,
}: {
  searchParams: Promise<{
    session?: string | string[];
    module?: string | string[];
  }>;
}) {
  // No auth gate — OSS runs without sign-in.
  const params = await searchParams;
  const sessionId =
    typeof params.session === "string"
      ? params.session || null
      : params.session?.[0] || null;
  const moduleId =
    typeof params.module === "string"
      ? params.module || null
      : params.module?.[0] || null;

  // A session page is entirely driven by the persisted read model. Samples are
  // reserved for the no-session preview and never mask a real-session miss.
  const real = sessionId ? await loadSession(sessionId) : null;
  const isSample = sessionId === null;
  const scorecard = isSample ? SAMPLE_SCORECARD : (real?.scorecard ?? null);
  const weakAreas = scorecard?.weak_competencies ?? [];
  const studyModules: StudyModule[] | null = isSample
    ? SAMPLE_STUDY_PLAN
    : (real?.study_plan?.modules ?? null);
  const selectedModule =
    studyModules?.find((module) => module.id === moduleId) ?? null;

  return (
    <main className="mx-auto max-w-[1100px] px-6 py-12">
      {/* Header */}
      <header className="flex items-center justify-between">
        <Link href="/" className="no-underline">
          <Eyebrow>DeepInterview</Eyebrow>
        </Link>
        <div className="flex items-center gap-3">
          {isSample && <Badge variant="outline">Preview (sample data)</Badge>}
          <LanguageToggle />
        </div>
      </header>

      <div className="mt-6">
        <h1 className="font-serif text-4xl text-ink">Prep Coach</h1>
        <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted">
          {isSample ? (
            <>
              Here&apos;s how the coach works, shown with sample weak areas —
              finish an interview and open the coach from your report to get
              your real plan.
            </>
          ) : (
            <>
              Your interview surfaced a few weak areas. Here&apos;s the plan to
              close them - study, drill, talk it through, then run it back.
            </>
          )}
        </p>
      </div>

      {/* Loop-back banner */}
      <section className="mt-6">
        <div className="flex flex-col items-start gap-4 rounded-card border border-line bg-accent-soft px-6 py-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-start gap-3">
            <RefreshCw
              className="mt-0.5 h-5 w-5 shrink-0 text-accent"
              aria-hidden
            />
            <div>
              <h2 className="font-serif text-lg text-ink">
                Turn weak areas into your next mock
              </h2>
              <p className="mt-0.5 text-[13.5px] text-muted">
                The fastest way to improve is to study, then test under
                pressure. Loop straight back into a tailored interview.
              </p>
            </div>
          </div>
          <Link
            href="/setup"
            className={buttonClasses({ className: "sm:shrink-0" })}
          >
            Start a new mock
            <ArrowRight className="h-4 w-4" aria-hidden />
          </Link>
        </div>
      </section>

      {/* Study plan + grounded chat side by side on wide screens */}
      <section className="mt-10 grid gap-8 lg:grid-cols-[1.15fr_1fr]">
        {studyModules ? (
          <StudyPlan
            modules={studyModules}
            weakAreas={weakAreas}
            sessionId={sessionId ?? undefined}
          />
        ) : (
          <section
            className="rounded-card border border-line bg-panel px-6 py-8"
            aria-labelledby="coach-plan-unavailable-heading"
          >
            <Eyebrow>Gap → study path</Eyebrow>
            <h2
              id="coach-plan-unavailable-heading"
              className="mt-2 font-serif text-2xl text-ink"
            >
              Your coach plan is unavailable
            </h2>
            <p className="mt-2 text-[14px] leading-relaxed text-muted">
              We kept your completed interview scorecard, but could not load a
              persisted plan for this session. Rescore or retry to generate it.
            </p>
          </section>
        )}
        <GroundedChat sessionId={sessionId} />
      </section>

      {selectedModule && (
        <section
          className="mt-10 rounded-card border border-line bg-panel px-6 py-6"
          aria-labelledby="selected-module-heading"
        >
          <Eyebrow>Module detail</Eyebrow>
          <h2
            id="selected-module-heading"
            className="mt-2 font-serif text-2xl text-ink"
          >
            {selectedModule.title}
          </h2>
          <p className="mt-2 text-[14px] leading-relaxed text-muted">
            {selectedModule.rationale}
          </p>
          <p className="mt-3 text-[12px] font-mono text-faint">
            {selectedModule.competency} · {selectedModule.est_min} min
          </p>
        </section>
      )}

      {/* Flashcards + mastery graph */}
      <section className="mt-12 grid gap-10 lg:grid-cols-2">
        <Flashcards />
        <MasteryGraphView />
      </section>

      {/* Voice Socratic mode */}
      <section className="mt-12">
        <SocraticCta />
      </section>
    </main>
  );
}
