from copy import deepcopy

import release_gate

SHA = 'a' * 40


def results():
    return {
        'workflow_runs': [
            {'name': name, 'head_sha': SHA, 'head_branch': 'main', 'event': 'push',
             'status': 'completed', 'conclusion': 'success'}
            for name in release_gate.REQUIRED_WORKFLOWS
        ],
    }


def test_required_workflows_must_pass_for_exact_main_push():
    clean = results()
    assert release_gate.completed_workflows(clean, SHA)
    for field, changed in (
        ('head_sha', 'b' * 40), ('head_branch', 'qa'), ('event', 'pull_request'),
        ('status', 'in_progress'), ('conclusion', 'failure'),
    ):
        data = deepcopy(clean)
        data['workflow_runs'][0][field] = changed
        assert not release_gate.completed_workflows(data, SHA)
    clean['workflow_runs'].pop()
    assert not release_gate.completed_workflows(clean, SHA)


def test_gate_waits_for_ci_and_exact_production_backend(monkeypatch):
    monkeypatch.setenv('RAILWAY_GIT_COMMIT_SHA', SHA)
    monkeypatch.setenv('RAILWAY_GIT_BRANCH', 'main')
    monkeypatch.setattr(release_gate.time, 'sleep', lambda _seconds: None)
    checked = []

    def read(url):
        checked.append(url)
        if url.startswith(release_gate.ACTIONS):
            return results() if len(checked) > 1 else {'workflow_runs': []}
        if len(checked) == 3:
            return {'environment': 'production', 'commit': 'b' * 40}
        return {'environment': 'production', 'commit': SHA}

    monkeypatch.setattr(release_gate, 'read_json', read)
    assert release_gate.main() == 0
    assert checked[0] == checked[1]
    assert checked[2:] == [release_gate.BACKEND_VERSION] * 2


def test_gate_rejects_non_main_without_network(monkeypatch):
    monkeypatch.setenv('RAILWAY_GIT_COMMIT_SHA', SHA)
    monkeypatch.setenv('RAILWAY_GIT_BRANCH', 'qa')

    def unexpected(_url):
        raise AssertionError('Non-main builds should never check production.')

    monkeypatch.setattr(release_gate, 'read_json', unexpected)
    assert release_gate.main() == 1
