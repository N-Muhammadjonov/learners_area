"""Verify a production bot's exact main revision before Railway starts it."""

from __future__ import annotations

import json
import os
import re
import sys
import time
from urllib.error import URLError
from urllib.request import Request, urlopen

ACTIONS = 'https://api.github.com/repos/N-Muhammadjonov/learners_area/actions/runs'
BACKEND_VERSION = 'https://learnersarea.uz/api/version'
REQUIRED_WORKFLOWS = frozenset((
    'Full stability regression', 'Coin Economy end-to-end checks',
    'Parent Connect integration review', 'Telegram handoff regression checks',
))
MAX_WAIT_SECONDS = 1_200
CHECK_INTERVAL_SECONDS = 30


def read_json(url: str) -> dict:
    request = Request(url, headers={'Accept': 'application/json', 'User-Agent': 'Learners-Area-release-check'})
    with urlopen(request, timeout=8) as result:
        return json.loads(result.read(512_000))


def completed_workflows(payload: dict, sha: str) -> bool:
    successful = {
        run.get('name') for run in payload.get('workflow_runs', [])
        if run.get('head_sha') == sha and run.get('head_branch') == 'main'
        and run.get('event') == 'push' and run.get('status') == 'completed'
        and run.get('conclusion') == 'success'
    }
    return REQUIRED_WORKFLOWS <= successful


def main() -> int:
    sha = os.environ.get('RAILWAY_GIT_COMMIT_SHA', '')
    branch = os.environ.get('RAILWAY_GIT_BRANCH', '')
    if branch != 'main' or not re.fullmatch(r'[a-f0-9]{40}', sha):
        print('An exact GitHub main revision is required for the bot deployment.', file=sys.stderr, flush=True)
        return 1

    deadline = time.monotonic() + MAX_WAIT_SECONDS
    endpoint = f'{ACTIONS}?branch=main&event=push&head_sha={sha}&per_page=30'
    workflows_passed = False
    print(f'Waiting for CI and the backend deployment for {sha[:7]}.', flush=True)
    while time.monotonic() < deadline:
        try:
            if not workflows_passed:
                workflows_passed = completed_workflows(read_json(endpoint), sha)
            if workflows_passed:
                backend = read_json(BACKEND_VERSION)
                if backend.get('environment') == 'production' and backend.get('commit') == sha:
                    print(f'CI and the backend deployment verified for {sha[:7]}.', flush=True)
                    return 0
        except (URLError, OSError, ValueError, AttributeError, TypeError):
            # A transient failure never grants permission to start the bot.
            pass
        time.sleep(min(CHECK_INTERVAL_SECONDS, max(0, deadline - time.monotonic())))
    print(f'Release checks did not finish for {sha[:7]}.', file=sys.stderr, flush=True)
    return 1


if __name__ == '__main__':
    raise SystemExit(main())
