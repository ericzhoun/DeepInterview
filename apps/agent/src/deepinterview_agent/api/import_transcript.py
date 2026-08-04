"""Import a ChatGPT voice transcript into the normal interview scoring flow."""

from __future__ import annotations

import re
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException
from pydantic import BaseModel, ConfigDict, Field

from ..core.deps import build_deps
from ..post import run_score
from ..shared_models import (
    AnswerRecord,
    CandidateProfile,
    CompanyIntel,
    GapAnalysis,
    InterviewContext,
    JobSpec,
    LanguageMode,
    PlannedQuestion,
    PrepRequest,
    QuestionPlan,
    RubricItem,
    ScoreRequest,
)

router = APIRouter()
_MAX_TRANSCRIPT_LEN = 250_000


class TranscriptImportRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    transcript: str = Field(min_length=20)
    role: str = "Imported interview"
    company: str = ""
    source_session_id: str | None = None


class TranscriptImportResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    session_id: str


_LABEL_RE = re.compile(r"^\s*(interviewer|assistant|chatgpt|you|user|candidate)\s*:\s*(.*)$", re.IGNORECASE)
_CANDIDATE_LABELS = {"you", "user", "candidate"}
_QUESTION_LABELS = {"interviewer", "assistant", "chatgpt"}


def _parse_turns(raw: str) -> list[tuple[str, str]]:
    """Parse common ChatGPT export labels while preserving multiline turns."""
    turns: list[tuple[str, str]] = []
    current_role: str | None = None
    current_lines: list[str] = []

    def flush() -> None:
        if current_role and "\n".join(current_lines).strip():
            turns.append((current_role, "\n".join(current_lines).strip()))

    for line in raw.replace("\r\n", "\n").split("\n"):
        match = _LABEL_RE.match(line)
        if match:
            flush()
            current_role = match.group(1).lower()
            current_lines.clear()
            if match.group(2).strip():
                current_lines.append(match.group(2).strip())
        elif current_role:
            current_lines.append(line)

    flush()
    if not turns:
        # A plain pasted transcript is still useful: treat paragraphs as
        # alternating interviewer and candidate turns.
        paragraphs = [p.strip() for p in re.split(r"\n\s*\n", raw) if p.strip()]
        turns = [("interviewer" if i % 2 == 0 else "candidate", paragraph) for i, paragraph in enumerate(paragraphs)]
    return turns


def _competency(question: str) -> str:
    text = question.lower()
    if any(word in text for word in ("team", "conflict", "lead", "stakeholder", "feedback")):
        return "Leadership and collaboration"
    if any(word in text for word in ("design", "architecture", "scale", "system", "api", "database")):
        return "Technical depth"
    if any(word in text for word in ("challenge", "problem", "debug", "failure", "difficult")):
        return "Problem solving"
    return "Communication and clarity"


def _section(question: str) -> str:
    text = question.lower()
    if any(word in text for word in ("design", "architecture", "system", "api", "database", "code")):
        return "technical"
    if any(word in text for word in ("tell me about", "describe a time", "conflict", "challenge")):
        return "behavioral"
    return "intro"


def _parse_pairs(raw: str) -> list[tuple[str, str]]:
    pairs: list[tuple[str, str]] = []
    pending_question: str | None = None
    for role, text in _parse_turns(raw):
        if role in _QUESTION_LABELS:
            pending_question = text
        elif role in _CANDIDATE_LABELS and pending_question:
            pairs.append((pending_question, text))
            pending_question = None
    return pairs


def _build_context(
    req: TranscriptImportRequest,
    session_id: str,
    source_context: InterviewContext | None = None,
) -> InterviewContext:
    pairs = _parse_pairs(req.transcript)

    if not pairs:
        raise HTTPException(
            status_code=422,
            detail="Could not find question-and-answer turns. Use labels such as Interviewer: and You:.",
        )

    now = datetime.now(UTC).isoformat()
    if source_context is not None:
        if len(pairs) > len(source_context.plan.questions):
            raise HTTPException(
                status_code=422,
                detail="The imported transcript has more answers than the selected session's question plan.",
            )
        answers = [
            AnswerRecord(
                question_id=source_context.plan.questions[index - 1].id,
                transcript=answer_text,
                started_at=now,
                ended_at=now,
            )
            for index, (_question_text, answer_text) in enumerate(pairs, start=1)
        ]
        return source_context.model_copy(
            deep=True,
            update={"session_id": session_id, "cursor": 0, "answers": answers, "scorecard": None},
        )

    questions: list[PlannedQuestion] = []
    answers: list[AnswerRecord] = []
    for index, (question_text, answer_text) in enumerate(pairs, start=1):
        question_id = f"imported_q_{index}"
        competency = _competency(question_text)
        questions.append(
            PlannedQuestion(
                id=question_id,
                section=_section(question_text),
                text={"en": question_text},
                difficulty=3,
                rubric=[
                    RubricItem(criterion="Relevance", weight=0.4, description="Directly answers the question."),
                    RubricItem(criterion="Evidence", weight=0.35, description="Uses concrete examples, decisions, or outcomes."),
                    RubricItem(criterion="Clarity", weight=0.25, description="Explains the reasoning in a structured way."),
                ],
                followups=[],
                target_competency=competency,
            )
        )
        answers.append(
            AnswerRecord(
                question_id=question_id,
                transcript=answer_text,
                started_at=now,
                ended_at=now,
            )
        )

    role = req.role.strip() or "Imported interview"
    company = req.company.strip()
    return InterviewContext(
        session_id=session_id,
        candidate=CandidateProfile(
            name="Imported candidate",
            headline="Interview candidate",
            summary_120w="Candidate imported from a ChatGPT voice transcription.",
            years_experience=0,
            seniority="mid",
            skills=[],
            projects=[],
            achievements=[],
            education=[],
            spoken_languages=["en"],
        ),
        job=JobSpec(
            title=role,
            company_name=company,
            seniority="mid",
            must_have=[],
            nice_to_have=[],
            responsibilities=[],
            tech_stack=[],
            raw_text=f"Imported transcript for {role}",
        ),
        company=CompanyIntel(
            name=company,
            summary="No company profile was provided for this imported transcript.",
            industry=None,
            tech_stack=[],
            values=[],
            interview_process=[],
            recent_news=[],
            citations=[],
        ),
        gap=GapAnalysis(
            strengths=[], gaps=[], probe_targets=[], matched_skills=[], missing_skills=[], summary="Imported transcript"
        ),
        plan=QuestionPlan(
            sections_order=["intro", "behavioral", "technical", "coding", "wrap"],
            questions=questions,
            time_budget_min=max(1, len(questions) * 5),
            language_mode=LanguageMode(primary="en", mixed=False),
        ),
        answers=answers,
    )


@router.post("/api/import-transcript", response_model=TranscriptImportResponse)
async def import_transcript(req: TranscriptImportRequest) -> TranscriptImportResponse:
    if len(req.transcript) > _MAX_TRANSCRIPT_LEN:
        raise HTTPException(status_code=413, detail="Transcript is too large")
    deps = build_deps()
    # The imported context uses the same persisted session and scoring path as
    # a live interview, without running CV/JD preparation first.
    source_context = None
    if req.source_session_id:
        source_view = await deps.repo.get_session_view(req.source_session_id)
        if source_view is None or source_view.context is None:
            raise HTTPException(status_code=404, detail="Selected session was not found or has no context")
        source_context = source_view.context

    session_id = await deps.repo.create_session(
        PrepRequest(
            user_id=None,
            company=req.company,
            cv_url="imported-transcript",
            jd_text=req.role,
            language_mode=LanguageMode(primary="en", mixed=False),
        )
    )
    context = _build_context(req, session_id, source_context)
    await deps.repo.save_context(session_id, context)
    await deps.repo.update_status(session_id, "ready")
    await run_score(ScoreRequest(session_id=session_id), deps)
    return TranscriptImportResponse(session_id=session_id)
