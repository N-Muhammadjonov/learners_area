"""Frozen version reads stay bounded for both fixed and inline speaking attempts."""
import asyncio
import json
import uuid

import pytest

from app import main as core  # initialize the same routers as the export endpoint
from app.mock_system_port import _export_speaking_materials


@pytest.mark.parametrize("size", [1, 10, 50])
def test_fixed_speaking_export_reads_distinct_versions_once(size):
    refs = [uuid.uuid4() for _ in range(size)]
    versions = {ref: {"parts": [{"questionId": str(i)}]} for i, ref in enumerate(refs)}
    rows = [{"attempt_id": n, "mock_snapshot": json.dumps({"sections": [
        {"skill": "speaking", "contentVersionId": str(ref)}]})}
            for n, ref in enumerate(refs)]
    rows.append({**rows[0], "attempt_id": "duplicate"})
    rows.append({"attempt_id": "inline", "mock_snapshot": {"speakingMaterial": {"parts": [42]}}})
    rows.append({"attempt_id": "empty", "mock_snapshot": None})

    class Connection:
        calls = 0

        async def fetch(self, sql, ids):
            self.calls += 1
            assert "content_versions" in sql and ids == sorted(refs)
            return [{"id": ref, "content_snapshot": json.dumps(versions[ref])} for ref in reversed(ids)]

    con = Connection()
    found = asyncio.run(_export_speaking_materials(con, rows))
    assert con.calls == 1
    assert [found[n] for n in range(size)] == list(versions.values())
    assert found["duplicate"] == found[0] and found["empty"] is None
    assert found["inline"] == {"parts": [42]}
    assert asyncio.run(_export_speaking_materials(con, rows[-2:])) == {
        "inline": {"parts": [42]}, "empty": None}
    assert con.calls == 1
