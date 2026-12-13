"""Synthetic presentation and session compatibility. No private edition required."""
import hashlib
import json

import pytest

from app import browser_listening, mcq_programme_copy as programme
from app.step17_mcq_port import mcq_display_day, view
from test_academy_learning_journey import create_actor, journey, request

SOURCE = "Choose the blue tile. What colour is the tile?"
PROMPT = "What colour is the tile?"
OLD = "B) Bllue"
NEW = "B) Blue"
OPTIONS = ["A) Green", OLD, "C) Orange"]
DAY = 6
NUMBER = 2
EDIT = dict(day=DAY, position=NUMBER, sha256=hashlib.sha256(SOURCE.encode()).hexdigest(),
            prompt=PROMPT, label=dict(sha256=hashlib.sha256(OLD.encode()).hexdigest(), text=NEW))


@pytest.fixture
def edition(monkeypatch):
    monkeypatch.setattr(programme, "_EDITS", programme.load_edits(json.dumps([EDIT])))


def test_source_days_and_teacher_edits_are_isolated(edition):
    assert programme.prompt(DAY, NUMBER, SOURCE) == PROMPT
    assert programme.prompt(None, NUMBER, SOURCE) == SOURCE
    assert programme.prompt(DAY, NUMBER + 1, SOURCE) == SOURCE
    assert programme.prompt(DAY, NUMBER, SOURCE + " (edited)") == SOURCE + " (edited)"
    assert programme.source_day({"program_ref": "other", "program_ordinal": DAY}) is None
    assert programme.load_edits("[]") == {}


@pytest.mark.parametrize("rows", [
    [EDIT, EDIT], [dict(EDIT, day=0)], [dict(EDIT, position=True)], [dict(EDIT, sha256="bad")],
    [dict(EDIT, label=None)], [dict(EDIT, prompt="")], [dict(EDIT, correct_answer="other")],
    [dict(EDIT, label={"text": NEW})], [EDIT] * 151, {}, None,
])
def test_invalid_edition_is_rejected(rows):
    with pytest.raises(ValueError):
        programme.load_edits(json.dumps(rows))


def test_old_answer_stays_gradeable_with_revised_label(edition):
    question = dict(id="q", order=NUMBER, question_text=SOURCE, type_code="mcq_single",
                    options=OPTIONS, correct_answer=OLD, explanation="review")
    session = dict(id="s", stage="reasoned", notes=None, own_answer="draft",
                   chosen_answer=OLD, reasoning="historical selection")
    base = view(session, question)
    revised = view(session, question, DAY)
    assert base["mastered"] and revised["mastered"]
    assert base["session"]["chosenAnswer"] == OLD
    assert revised["session"]["chosenAnswer"] == revised["correctAnswer"] == revised["options"][1] == NEW
    assert view(session, question, DAY + 1) == base
    assert programme.option_labels(DAY, question, OPTIONS + [NEW]) == {}
    assert programme.option_labels(DAY, question, OPTIONS + [OLD]) == {}
    assert programme.option_labels(DAY, dict(question, type_code="mcq_multi"), OPTIONS) == {}


@pytest.mark.asyncio
@pytest.mark.parametrize("selection", [OLD, NEW, OPTIONS[0]])
async def test_published_card_selection_and_reload(journey, edition, selection):
    con, client = journey
    teacher = await create_actor(con, "Programme author", "teacher")
    peer = await create_actor(con, "Other learner", "student")
    test = await con.fetchval("""INSERT INTO listening_tests
        (created_by_user_id,title,audio_type,audio_url,publication_state,program_ref,program_ordinal)
        VALUES($1,'Practice','audio','/api/resources/listening/demo.mp3','published',
               'listening-mcq-program',$2) RETURNING id""", teacher["id"], DAY)
    ident = await con.fetchval("""INSERT INTO listening_questions
        (test_id,"order",type,type_code,question_text,options,correct_answer,explanation)
        VALUES($1,$2,'multiple_choice','mcq_single',$3,$4::jsonb,'B','review') RETURNING id""",
        test, NUMBER, SOURCE, json.dumps(OPTIONS))
    cards = await browser_listening.days(con, teacher, {}, mcq_display_day(DAY))
    assert cards["questions"][0]["questionText"] == PROMPT
    data = await request(client, teacher, "POST", "/api/listening/mcq", json={"questionId": str(ident)})
    path = "/api/listening/mcq/" + data["session"]["id"]
    assert data["question"]["questionText"] == PROMPT
    assert data["options"] is None and data["correctAnswer"] is None
    await request(client, peer, "GET", path, 404)
    shown = await request(client, teacher, "PATCH", path, json={"step": "revealed", "text": "notes"})
    assert shown["correctAnswer"] is None and shown["options"][1] == NEW
    await request(client, teacher, "PATCH", path, 400, json={"step": "chosen", "text": "invalid"})
    attempt = await request(client, teacher, "PATCH", path, json={"step": "chosen", "text": selection})
    after = await request(client, teacher, "GET", path)
    expected = selection in (NEW, OLD)
    assert after == attempt and after["outcome"] == ("correct" if expected else "incorrect")
    assert after["session"]["chosenAnswer"] == (NEW if expected else selection)
    saved = await con.fetchrow("""SELECT q.question_text,s.chosen_answer FROM listening_questions q
        JOIN listening_mcq_sessions s ON s.question_id=q.id WHERE q.id=$1""", ident)
    assert tuple(saved) == (SOURCE, OLD if expected else selection)
