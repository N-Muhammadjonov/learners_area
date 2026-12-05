"""Published Speaking topics and server-verified sequence completion."""
from __future__ import annotations

from .browser_common import live
from .study_plan_rules import (
    SPEAKING_TOPIC_KEY_SQL, speaking_topic_href, speaking_topic_source_key,
)

TOPIC_SCOPE = f"""{live('p')} AND p.is_active
    AND p.part IN ('part1','part2','part3')
    AND p.available_in @> '["practice_alone"]'::jsonb
    AND NOT EXISTS (SELECT 1 FROM activity_events e
        WHERE e.id=md5('deleted-content:'||p.id::text)::uuid
          AND e.type='CONTENT_DELETED')"""


def _material(part: str, topic: str, title: str) -> dict:
    return {
        "source_key": speaking_topic_source_key(part, topic),
        "title": "Speaking — " + title,
        "href": speaking_topic_href(part, topic),
    }


async def load_speaking_topics(con) -> dict[str, list[dict]]:
    rows = await con.fetch(f"""SELECT p.part::text AS part,
        {SPEAKING_TOPIC_KEY_SQL} AS topic_key,
        coalesce(min(nullif(btrim(p.topic), '')), 'IELTS practice') AS topic_title
        FROM speaking_prompts p WHERE {TOPIC_SCOPE}
        GROUP BY p.part, {SPEAKING_TOPIC_KEY_SQL}
        ORDER BY p.part, min(p.created_at), min(p.id::text)""")
    result = {part: [] for part in ("part1", "part2", "part3")}
    for row in rows:
        result[row["part"]].append(_material(
            row["part"], row["topic_key"], row["topic_title"]))
    return result


async def repair_saved_speaking_topics(con, cycle) -> None:
    """Convert unfinished old question tasks without rewriting completed history."""
    rows = await con.fetch(f"""SELECT t.day_number,t.slot,t.title,
        p.part::text AS part, {SPEAKING_TOPIC_KEY_SQL} AS topic_key,
        coalesce(nullif(btrim(p.topic), ''), 'IELTS practice') AS topic_title
        FROM study_plan_30_tasks t JOIN speaking_prompts p
          ON p.id::text=split_part(t.source_key, ':', 2)
        WHERE t.cycle_id=$1 AND t.day_number >= $2 AND t.kind='speaking'
          AND t.completed_at IS NULL AND t.source_key LIKE 'speaking:%'
          AND {TOPIC_SCOPE} ORDER BY t.day_number,t.slot""",
        cycle["id"], cycle["current_day"])
    updates = []
    for row in rows:
        material = _material(row["part"], row["topic_key"], row["topic_title"])
        _, sep, coaching = row["title"].partition(" · ")
        coaching = coaching.replace("One recording", "Record every question in the topic")
        title = (material["title"] + sep + coaching)[:350]
        updates.append((cycle["id"], row["day_number"], row["slot"], title,
                        material["href"], material["source_key"]))
    if updates:
        await con.executemany("""UPDATE study_plan_30_tasks
            SET title=$4,href=$5,source_key=$6
            WHERE cycle_id=$1 AND day_number=$2 AND slot=$3
              AND completed_at IS NULL AND source_key LIKE 'speaking:%'""", updates)


async def completed_speaking_topic(con, uid, source_key, opened_at, now, zone):
    """Require a submitted recording for every available question in the topic."""
    prefix, part, digest = source_key.split(":", 2)
    if prefix != "speaking-topic" or part not in ("part1", "part2", "part3"):
        return None
    return await con.fetchval(f"""WITH topic_answers AS (
        SELECT p.id, min(a.submitted_at) AS answered_at
        FROM speaking_prompts p
        LEFT JOIN speaking_attempts a ON a.prompt_id=p.id AND a.user_id=$1
          AND a.status IN ('submitted','reviewed') AND a.recording_size>0
          AND a.submitted_at >= $4 AND a.submitted_at <= $5
          AND ($6::text IS NULL OR EXTRACT(ISODOW FROM a.submitted_at AT TIME ZONE $6) <> 7)
        WHERE {TOPIC_SCOPE} AND p.part::text=$2
          AND md5({SPEAKING_TOPIC_KEY_SQL})=$3
        GROUP BY p.id
    )
    SELECT CASE WHEN count(*)>0 AND count(answered_at)=count(*)
                THEN max(answered_at) END FROM topic_answers""",
        uid, part, digest, opened_at, now, zone)
