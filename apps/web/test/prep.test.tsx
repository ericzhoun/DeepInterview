import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import PrepPage from "@/app/prep/page";
import { StudyPlan } from "@/components/prep/study-plan";
import { formatInterviewQuestionsMarkdown } from "@/lib/interview-questions";
import { SAMPLE_INTERVIEW_CONTEXT } from "@deepinterview/shared";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: vi.fn() }),
}));

const persistedModule = {
  id: "m1",
  title: "Persisted distributed systems drill",
  competency: "Distributed Systems",
  status: "learning" as const,
  est_min: 30,
  rationale: "The persisted plan for this exact interview.",
};

describe("Interview question export", () => {
  it("formats the prepared session questions as Markdown in plan order", () => {
    const markdown = formatInterviewQuestionsMarkdown(SAMPLE_INTERVIEW_CONTEXT);

    expect(markdown).toContain(
      "# Interview questions for Staff Backend Engineer at Acme Payments",
    );
    expect(markdown).toContain(
      "## 1. Tell me about a time you drove a technical decision across multiple teams.",
    );
    expect(markdown).toContain("- Section: behavioral");
    expect(markdown.indexOf("## 1.")).toBeLessThan(markdown.indexOf("## 2."));
  });
});

describe("Prep Coach persisted plans", () => {
  it("renders the persisted module and preserves session and module in Start links", () => {
    const html = renderToStaticMarkup(
      <StudyPlan
        modules={[persistedModule]}
        sessionId="sess_real"
        weakAreas={[persistedModule.competency]}
      />,
    );

    expect(html).toContain(persistedModule.title);
    expect(html).not.toContain("The STAR frame, drilled");
    expect(html).toContain("/prep?module=m1&amp;session=sess_real");
  });

  it("does not render sample STAR content for an unavailable real-session plan", async () => {
    const originalFetch = globalThis.fetch;
    globalThis.fetch = async () =>
      new Response(
        JSON.stringify({
          session_id: "sess_no_plan",
          status: "complete",
          progress: [],
          prep_warnings: [],
          context: null,
          scorecard: null,
          study_plan: null,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );

    try {
      const page = await PrepPage({
        searchParams: Promise.resolve({ session: "sess_no_plan" }),
      });
      const html = renderToStaticMarkup(page);

      expect(html).toContain("Your coach plan is unavailable");
      expect(html).not.toContain("The STAR frame, drilled");
    } finally {
      globalThis.fetch = originalFetch;
    }
  });
});
