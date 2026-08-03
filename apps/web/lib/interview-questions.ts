import type { InterviewContext } from "@deepinterview/shared";

/** Format the prepared question plan as a portable Markdown document. */
export function formatInterviewQuestionsMarkdown(
  context: InterviewContext,
): string {
  const { job, plan } = context;
  const title = job.title || "Interview";
  const company = job.company_name ? ` at ${job.company_name}` : "";
  const primaryLanguage = plan.language_mode.primary;

  const questions = plan.questions
    .map((question, index) => {
      const text = question.text[primaryLanguage] ?? question.text.en;
      return [
        `## ${index + 1}. ${text}`,
        `- Section: ${question.section}`,
        `- Difficulty: ${question.difficulty}/5`,
        `- Focus: ${question.target_competency}`,
      ].join("\n");
    })
    .join("\n\n");

  return [
    `# Interview questions for ${title}${company}`,
    "",
    `Time budget: ${plan.time_budget_min} minutes`,
    "",
    questions,
    "",
  ].join("\n");
}

export function downloadInterviewQuestions(
  context: InterviewContext,
  sessionId: string,
): void {
  const blob = new Blob([formatInterviewQuestionsMarkdown(context)], {
    type: "text/markdown;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");

  link.href = url;
  link.download = `interview-questions-${sessionId}.md`;
  link.click();
  URL.revokeObjectURL(url);
}
