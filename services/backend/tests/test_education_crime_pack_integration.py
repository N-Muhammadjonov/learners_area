"""Real PostgreSQL and HTTP coverage for the expanded Education and corrected Crime packs.

The journey fixture creates a dedicated localhost database, migrates it, and destroys
it after the test. These tests never connect to a hosted or production database.
"""
from __future__ import annotations

import json
from pathlib import Path

import pytest

from app import step21_packs_port
from app.step19_vocab_games_port import GAMES
from app.step21_vocab_batch import normalize_term
from app.vocabulary_game_content import gap_item
from app.vocabulary_packs_port import built_in_packs
from test_academy_learning_journey import create_actor, journey, request
from tools import crime_examples_release

ROOT = Path(__file__).resolve().parents[1]
COVERAGE = json.loads((ROOT / "tests/fixtures/crime_example_changes.json").read_text())
GROUPS = json.loads((ROOT / "app/vocabulary_pack_groups.json").read_text())["education"]
PACKS = "/api/vocabulary/packs"
GAMES_URL = "/api/vocabulary/games"


def pack(slug):
    return next(p for p in built_in_packs() if p["id"] == slug)


async def saved(conn, actor):
    rows = await conn.fetch("SELECT * FROM user_vocabulary WHERE user_id=$1 ORDER BY id", actor["id"])
    return {row["id"]: dict(row) for row in rows}


async def points(conn, actor):
    return [dict(r) for r in await conn.fetch(
        "SELECT * FROM vocab_point_events WHERE user_id=$1 ORDER BY id", actor["id"])]


async def summary(client, actor, slug):
    return next(p for p in (await request(client, actor, "GET", PACKS))["packs"] if p["id"] == slug)


def batch_url(game, index):
    return f"{GAMES_URL}?set=topic&topicPack=education&game={game}&batches=1&batch={index}"


async def answer(client, actor, game, index, word, submission, expected=200):
    return await request(client, actor, "POST", GAMES_URL, expected, json={
        "entryId": word["id"], "set": "topic", "topicPack": "education",
        "gameId": game, "batchIndex": index, "submission": submission,
    })


@pytest.mark.asyncio
async def test_education_upgrade_import_is_idempotent_and_every_section_works(journey, monkeypatch):
    conn, client = journey
    learner = await create_actor(conn, "Education upgrade QA", "student")
    other = await create_actor(conn, "Education isolation QA", "student")
    education = pack("education")
    total = len(education["words"])
    assert total == 229
    legacy = {**education, "words": education["words"][:12]}
    with monkeypatch.context() as m:
        m.setattr(step21_packs_port, "built_in_packs", lambda: [legacy])
        response = await request(client, learner, "POST", PACKS, json={"packId": "education"})
        assert response["added"] == 12

    folder = await conn.fetchval(
        "SELECT id FROM vocab_folders WHERE user_id=$1 AND name='Education'", learner["id"])
    assert folder
    await conn.execute("UPDATE vocab_folders SET name='Education renamed' WHERE id=$1", folder)
    await conn.execute("""UPDATE user_vocabulary SET srs_stage=2,correct_count=3,
        mastery='known',next_review_at=now()+interval '7 days' WHERE user_id=$1""", learner["id"])
    before = await saved(conn, learner)
    before_points = await points(conn, learner)
    assert (await summary(client, learner, "education"))["updateAvailable"] is True
    assert (await summary(client, other, "education"))["added"] is False
    response = await request(client, learner, "POST", PACKS, json={"packId": "education"})
    assert (response["added"], response["duplicates"]) == (total - 12, 12)
    after = await saved(conn, learner)
    assert len(after) == total
    assert {k: after[k] for k in before} == before
    assert await points(conn, learner) == before_points
    assert {r["folder_id"] for r in after.values()} == {folder}
    assert await conn.fetchval("SELECT count(*) FROM vocab_folders WHERE user_id=$1", learner["id"]) == 1
    assert await conn.fetchval("""SELECT count(*) FROM user_vocabulary_pack_memberships m
        JOIN user_vocabulary v ON v.id=m.vocabulary_id
        WHERE v.user_id=$1 AND m.pack_slug='education' AND m.folder_id=$2""", learner["id"], folder) == total
    assert "updateAvailable" not in await summary(client, learner, "education")
    repeat = await request(client, learner, "POST", PACKS, json={"packId": "education"})
    assert (repeat["added"], repeat["duplicates"]) == (0, total)
    assert await saved(conn, learner) == after
    assert await saved(conn, other) == {}

    first = await request(client, learner, "GET", batch_url("cards", 0))
    assert first["count"] == 12
    await request(client, learner, "GET", batch_url("cards", 1), 403)
    await answer(client, other, "cards", 0, first["words"][0], {"kind": "self", "known": True}, 404)
    assert len(GROUPS) == 17
    for index, group in enumerate(GROUPS):
        batch = await request(client, learner, "GET", batch_url("cards", index))
        assert batch["total"] == total and batch["count"] == group["end"]-group["start"]
        assert batch["batches"][index]["unlocked"] is True
        expected_terms = [normalize_term(w["term"]) for w in education["words"][group["start"]:group["end"]]]
        assert [w["term"] for w in batch["words"]] == expected_terms
        for word in batch["words"]:
            result = await answer(client, learner, "cards", index, word, {"kind": "self", "known": True})
            assert result["correct"] is True and result["verified"] is False
        for game in GAMES[1:]:
            practice = await request(client, learner, "GET", batch_url(game, index))
            assert practice["total"] == total
            assert [w["id"] for w in practice["words"]] == [w["id"] for w in batch["words"]]
            assert all(g["unlocked"] for g in practice["batches"])
            word = practice["words"][0]
            if game == "match":
                submission = {"kind": "pair", "pairEntryId": word["id"]}
            elif game == "builder":
                submission = {"kind": "sentence", "text": word["exampleSentence"]}
            else:
                text = gap_item(word)[1] if game == "gap" else word["term"]
                submission = {"kind": "spelling", "text": text}
            verdict = await answer(client, learner, game, index, word, submission)
            assert verdict["correct"] and verdict["verified"], (game, word["term"])
        if index == 0:
            rejected = await answer(client, learner, "gap", 0, batch["words"][0],
                                    {"kind": "spelling", "text": "deliberately wrong"})
            assert rejected["correct"] is False and rejected["awarded"] == 0

    last = await request(client, learner, "GET", batch_url("cards", len(GROUPS) - 1))
    assert all(g["complete"] for g in last["batches"])
    await request(client, learner, "GET", batch_url("gap", len(GROUPS)), 404)
    # Use-it reads the real saved words by folder, including all pages.
    use_words = []
    for offset in range(0, total, 100):
        page = await request(client, learner, "GET",
            f"/api/vocabulary/sentences?view=words&limit=100&offset={offset}&folderId={folder}")
        use_words.extend(page["words"])
        assert page["hasMore"] is (offset + 100 < total)
    assert {w["id"] for w in use_words} == {str(i) for i in after}
    # A word not answered in a practice game is still due and can be revised normally.
    last_word = last["words"][-1]
    review = await request(client, learner, "POST", f"/api/vocabulary/{last_word['id']}/review",
                           json={"outcome": "correct"})
    assert review["ok"] and review["points"] == 1
    await request(client, learner, "POST", f"/api/vocabulary/{last_word['id']}/review",
                  409, json={"outcome": "correct"})
    await request(client, other, "POST", f"/api/vocabulary/{last_word['id']}/review",
                  404, json={"outcome": "correct"})


@pytest.mark.asyncio
async def test_crime_upgrade_updates_all_28_examples_without_changing_learner_records(journey, monkeypatch):
    conn, client = journey
    learner = await create_actor(conn, "Crime canonical QA", "student")
    other = await create_actor(conn, "Crime personal edit QA", "student")
    current = pack("crime")
    replacements = {(c["term"], c["partOfSpeech"], c["definitionEn"]): c for c in COVERAGE}
    assert len(replacements) == 28
    def old_word(w):
        change = replacements.get((w["term"], w["partOfSpeech"], w["definitionEn"]))
        return {**w, "example": change["oldExample"]} if change else w
    legacy = {**current, "words": [old_word(w) for w in current["words"]]}
    with monkeypatch.context() as m:
        m.setattr(step21_packs_port, "built_in_packs", lambda: [legacy])
        for actor in (learner, other):
            response = await request(client, actor, "POST", PACKS, json={"packId": "crime"})
            assert response["added"] == 271
    private = await conn.fetchval("""SELECT uv.id FROM user_vocabulary uv JOIN lexemes l ON l.id=uv.lexeme_id
        WHERE uv.user_id=$1 AND l.term='theft'""", other["id"])
    await request(client, other, "PATCH", f"/api/vocabulary/{private}",
                  json={"exampleSentence": "The theft of my bag surprised me."})
    before = await saved(conn, learner)
    other_before = await saved(conn, other)
    before_points = await points(conn, learner)
    lexemes = {r["id"]: dict(r) for r in await conn.fetch("SELECT * FROM lexemes")}
    migration = ROOT / "migrations/20261206151500_crime_natural_examples.sql"
    assert migration.read_bytes() == (ROOT.parents[1] / "supabase/migrations" / migration.name).read_bytes()
    await conn.execute('''CREATE SCHEMA supabase_migrations;
        CREATE TABLE supabase_migrations.schema_migrations (
            version text PRIMARY KEY, name text, statements text[])''')
    assert await crime_examples_release.upgrade(conn) == [migration.name]
    assert await crime_examples_release.upgrade(conn, apply=True) == [migration.name]
    assert await crime_examples_release.verify_upgrade(conn) == {
        'remaining_old_crime_examples': 0, 'crime_example_migrations': 1}
    actual = {r["id"]: dict(r) for r in await conn.fetch("SELECT * FROM lexemes")}
    assert actual.keys() == lexemes.keys()
    changed = 0
    for key, row in lexemes.items():
        correction = next((c for c in COVERAGE if normalize_term(c["term"]) == row["term"]
            and c["partOfSpeech"] == row["part_of_speech"] and c["definitionEn"] == row["definition_en"]
            and c["oldExample"] == row["example_sentence"] and row["provenance"] in ("authored", "topic_pack")
            and row["verification_status"] == "verified"), None)
        expected = {**row, "example_sentence": correction["newExample"]} if correction else row
        assert actual[key] == expected, row["term"]
        changed += correction is not None
    assert changed == 28
    assert await crime_examples_release.upgrade(conn, apply=True) == []
    assert {r["id"]: dict(r) for r in await conn.fetch("SELECT * FROM lexemes")} == actual
    assert await saved(conn, learner) == before
    assert await saved(conn, other) == other_before
    assert await points(conn, learner) == before_points
    assert await conn.fetchval("""SELECT l.example_sentence FROM lexemes l JOIN user_vocabulary uv
        ON uv.lexeme_id=l.id WHERE uv.id=$1""", private) == "The theft of my bag surprised me."


@pytest.mark.asyncio
async def test_education_docx_upgrade_preserves_existing_173_cards(journey, monkeypatch):
    conn, client = journey
    learner = await create_actor(conn, "Education supplement QA", "student")
    education = pack("education")
    with monkeypatch.context() as m:
        m.setattr(step21_packs_port, "built_in_packs", lambda: [{**education, "words": education["words"][:173]}])
        imported = await request(client, learner, "POST", PACKS, json={"packId": "education"})
        assert imported["added"] == 173
    await conn.execute("UPDATE user_vocabulary SET srs_stage=2,correct_count=3,mastery='known' WHERE user_id=$1", learner["id"])
    before = await saved(conn, learner)
    assert (await summary(client, learner, "education"))["updateAvailable"] is True
    upgraded = await request(client, learner, "POST", PACKS, json={"packId": "education"})
    assert (upgraded["added"], upgraded["duplicates"]) == (56, 173)
    after = await saved(conn, learner)
    assert len(after) == 229
    assert {key: after[key] for key in before} == before
    assert "updateAvailable" not in await summary(client, learner, "education")
    for index in range(13, 17):
        result = await request(client, learner, "GET", batch_url("gap", index))
        group = GROUPS[index]
        assert [w["term"] for w in result["words"]] == [normalize_term(w["term"]) for w in education["words"][group["start"]:group["end"]]]
