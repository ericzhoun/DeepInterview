from deepinterview_agent.api.import_transcript import TranscriptImportRequest, _build_context


def test_import_transcript_pairs_labeled_multiline_turns():
    context = _build_context(
        TranscriptImportRequest(
            transcript=(
                "Interviewer: Tell me about a project you led.\n"
                "Please include the outcome.\n"
                "You: I led a migration and cut deploy time in half.\n\n"
                "Assistant: How do you resolve conflict?\n"
                "User: I start by aligning on the shared goal and then test assumptions."
            ),
            role="Engineering Manager",
            company="Acme",
        ),
        "sess_imported",
    )

    assert len(context.plan.questions) == 2
    assert context.plan.questions[0].text["en"].endswith("outcome.")
    assert context.answers[1].transcript.startswith("I start")
    assert context.job.title == "Engineering Manager"
    assert context.job.company_name == "Acme"


def test_import_transcript_reuses_previous_context_and_analysis_inputs():
    previous = _build_context(
        TranscriptImportRequest(transcript="Interviewer: Tell me about a project.\nYou: I shipped it."),
        "sess_previous",
    )
    imported = _build_context(
        TranscriptImportRequest(
            transcript="Interviewer: A new question.\nYou: I used a measured rollout.",
            source_session_id="sess_previous",
        ),
        "sess_new",
        previous,
    )

    assert imported.session_id == "sess_new"
    assert imported.job == previous.job
    assert imported.candidate == previous.candidate
    assert imported.plan == previous.plan
    assert imported.answers[0].question_id == previous.plan.questions[0].id
    assert imported.scorecard is None


def test_import_transcript_accepts_unlabeled_paragraphs():
    context = _build_context(
        TranscriptImportRequest(
            transcript="Tell me about a failure.\n\nI learned to add a rollback plan."
        ),
        "sess_plain",
    )

    assert len(context.plan.questions) == 1
    assert context.answers[0].transcript == "I learned to add a rollback plan."
