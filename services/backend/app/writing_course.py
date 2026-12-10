"""Plan topics and checked first-stage answers for Grammar for Writing."""
from functools import lru_cache
import json
from pathlib import Path


@lru_cache(maxsize=1)
def _index():
    return json.loads(Path(__file__).with_name("data").joinpath("writing_course_plan.json").read_text(encoding="utf-8"))


def topic_for(unit_id):
    index = _index()
    topic_id = unit_id[3:] if unit_id.startswith("wc-") else index["aliases"].get(unit_id)
    return index["topics"].get(topic_id)


def plan_units():
    for topic_id, item in _index()["topics"].items():
        unit_id = "wc-" + topic_id
        yield {
            "id": unit_id, "source": "writing", "group": item["group"],
            "level": item["level"], "title": item["title"],
            "href": "/app/grammar?tab=writing&book=" + unit_id,
            "weights": [[1, 1, 1] for _ in range(4)],
        }


def is_current_unit(unit):
    return unit["source"] != "writing" or not unit["id"].startswith("wr-")
