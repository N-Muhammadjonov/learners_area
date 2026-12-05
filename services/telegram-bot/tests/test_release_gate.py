from copy import deepcopy
from urllib.error import URLError

import release_gate

SHA = 'a' * 40
WORKFLOW_FILES = {
    'Full stability regression': '.github/workflows/ci.yml',
    'Coin Economy end-to-end checks': '.github/workflows/coin-economy-ci.yml',
    'Parent Connect integration review': '.github/workflows/parent-connect-integration-ci.yml',
    'Telegram handoff regression checks': '.github/workflows/telegram-handoff-ci.yml',
}


def results():
    return {
        'workflow_runs': [
            {'name': name, 'path': path, 'head_sha': SHA, 'head_branch': 'main', 'event': 'push',
             'status': 'completed', 'conclusion': 'success', 'run_number': 1, 'run_attempt': 1}
            for name, path in WORKFLOW_FILES.items()
        ],
    }


def test_required_workflows_must_pass_for_exact_main_push():
    clean = results()
    assert release_gate.completed_workflows(clean, SHA)
    for field, changed in (
        ('head_sha', 'b' * 40), ('head_branch', 'qa'), ('event', 'pull_request'),
        ('status', 'in_progress'), ('conclusion', 'failure'), ('conclusion', 'cancelled'),
        ('path', '.github/workflows/other.yml'),
    ):
        data = deepcopy(clean)
        data['workflow_runs'][0][field] = changed
        assert not release_gate.completed_workflows(data, SHA)
    clean['workflow_runs'].pop()
    assert not release_gate.completed_workflows(clean, SHA)


def test_latest_attempt_controls_each_required_workflow():
    data = results()
    first = data['workflow_runs'][0]
    data['workflow_runs'].append({**first, 'run_attempt': 2, 'conclusion': 'failure'})
    assert not release_gate.completed_workflows(data, SHA)
    data['workflow_runs'].reverse()
    assert not release_gate.completed_workflows(data, SHA)
    data['workflow_runs'].append({**first, 'run_number': 2})
    assert release_gate.completed_workflows(data, SHA)


def configure_polling(monkeypatch):
    monkeypatch.setenv('RAILWAY_GIT_COMMIT_SHA', SHA)
    monkeypatch.setenv('RAILWAY_GIT_BRANCH', 'main')
    clock = [0]
    monkeypatch.setattr(release_gate, 'MAX_WAIT_SECONDS', 3)
    monkeypatch.setattr(release_gate, 'CHECK_INTERVAL_SECONDS', 1)
    monkeypatch.setattr(release_gate.time, 'monotonic', lambda: clock[0])

    def advance(seconds):
        clock[0] += seconds

    monkeypatch.setattr(release_gate.time, 'sleep', advance)
    return clock


def test_gate_waits_for_ci_and_exact_production_backend(monkeypatch):
    configure_polling(monkeypatch)
    action_results = iter([{'workflow_runs': []}, results(), results()])
    backend_results = iter([
        {'environment': 'production', 'commit': 'b' * 40},
        {'environment': 'production', 'commit': SHA},
    ])
    checked = []

    def read(url):
        if url.startswith(release_gate.ACTIONS):
            checked.append('actions')
            return next(action_results)
        assert url == release_gate.BACKEND_VERSION
        checked.append('backend')
        return next(backend_results)

    monkeypatch.setattr(release_gate, 'read_json', read)
    assert release_gate.main() == 0
    assert checked == ['actions', 'actions', 'backend', 'actions', 'backend']


def test_failed_rerun_while_waiting_for_backend_blocks_release(monkeypatch):
    configure_polling(monkeypatch)
    failed = results()
    failed['workflow_runs'][0]['conclusion'] = 'cancelled'
    action_results = iter([results(), failed, failed])
    backend_results = iter([
        {'environment': 'production', 'commit': 'b' * 40},
        {'environment': 'production', 'commit': SHA},
    ])

    def read(url):
        if url.startswith(release_gate.ACTIONS):
            return next(action_results)
        return next(backend_results)

    monkeypatch.setattr(release_gate, 'read_json', read)
    assert release_gate.main() == 1


def test_gate_recovers_from_temporary_github_failure(monkeypatch):
    configure_polling(monkeypatch)
    responses = iter([
        URLError('temporary outage'), results(), {'environment': 'production', 'commit': SHA},
    ])

    def read(_url):
        response = next(responses)
        if isinstance(response, URLError):
            raise response
        return response

    monkeypatch.setattr(release_gate, 'read_json', read)
    assert release_gate.main() == 0


def test_gate_rejects_backend_result_returned_after_deadline(monkeypatch):
    clock = configure_polling(monkeypatch)

    def read(url):
        if url.startswith(release_gate.ACTIONS):
            return results()
        clock[0] = release_gate.MAX_WAIT_SECONDS + 1
        return {'environment': 'production', 'commit': SHA}

    monkeypatch.setattr(release_gate, 'read_json', read)
    assert release_gate.main() == 1


def test_gate_rejects_non_main_without_network(monkeypatch):
    monkeypatch.setenv('RAILWAY_GIT_COMMIT_SHA', SHA)
    monkeypatch.setenv('RAILWAY_GIT_BRANCH', 'qa')

    def unexpected(_url):
        raise AssertionError('Non-main builds should never check production.')

    monkeypatch.setattr(release_gate, 'read_json', unexpected)
    assert release_gate.main() == 1
