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
REQUIRED_WORKFLOWS = {
    'Full stability regression': '.github/workflows/ci.yml',
    'Coin Economy end-to-end checks': '.github/workflows/coin-economy-ci.yml',
    'Parent Connect integration review': '.github/workflows/parent-connect-integration-ci.yml',
    'Telegram handoff regression checks': '.github/workflows/telegram-handoff-ci.yml',
}
MAX_WAIT_SECONDS = 1_200
CHECK_INTERVAL_SECONDS = 30


def read_json(url: str) -> dict[str, object]:
    request = Request(url, headers={'Accept': 'application/json', 'User-Agent': 'Learners-Area-release-check'})
    with urlopen(request, timeout=8) as result:
        payload = json.loads(result.read(512_000))
    if not isinstance(payload, dict):
        raise ValueError('Expected a JSON object')
    return payload


def completed_workflows(payload: dict[str, object], sha: str) -> bool:
    runs = payload.get('workflow_runs')
    if not isinstance(runs, list):
        return False

    latest: dict[str, tuple[tuple[int, int], bool]] = {}
    for run in runs:
        if not isinstance(run, dict):
            return False
        name = run.get('name')
        if not isinstance(name, str) or name not in REQUIRED_WORKFLOWS:
            continue
        if (run.get('path') != REQUIRED_WORKFLOWS[name] or run.get('head_sha') != sha
                or run.get('head_branch') != 'main' or run.get('event') != 'push'):
            continue
        number, attempt = run.get('run_number'), run.get('run_attempt')
        if type(number) is not int or type(attempt) is not int or min(number, attempt) < 1:
            return False
        rank = (number, attempt)
        success = run.get('status') == 'completed' and run.get('conclusion') == 'success'
        previous = latest.get(name)
        if previous is None or rank > previous[0]:
            latest[name] = (rank, success)
        elif rank == previous[0]:
            latest[name] = (rank, previous[1] and success)
    return latest.keys() == REQUIRED_WORKFLOWS.keys() and all(success for _, success in latest.values())


def main() -> int:
    sha = os.environ.get('RAILWAY_GIT_COMMIT_SHA', '')
    branch = os.environ.get('RAILWAY_GIT_BRANCH', '')
    if branch != 'main' or not re.fullmatch(r'[a-f0-9]{40}', sha):
        print('An exact GitHub main revision is required for the bot deployment.', file=sys.stderr, flush=True)
        return 1

    deadline = time.monotonic() + MAX_WAIT_SECONDS
    endpoint = f'{ACTIONS}?branch=main&event=push&head_sha={sha}&per_page=30'
    print(f'Waiting for CI and the backend deployment for {sha[:7]}.', flush=True)
    while time.monotonic() < deadline:
        try:
            if completed_workflows(read_json(endpoint), sha) and time.monotonic() < deadline:
                backend = read_json(BACKEND_VERSION)
                if (backend.get('environment') == 'production' and backend.get('commit') == sha
                        and time.monotonic() < deadline):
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
