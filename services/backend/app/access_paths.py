"""HTTP route scopes for restricted account roles."""

BRANCH_API = '/api/staff/academy/branches'
SESSION_PATHS = {
    '/api/auth/logout', '/api/auth/state', '/api/auth/changes',
    '/api/workspace/season', '/api/frontend/session', '/api/profile/me',
}


def branch_path_allowed(path: str) -> bool:
    return path in SESSION_PATHS or path == BRANCH_API or path.startswith(BRANCH_API + '/')


def guardian_path_allowed(path: str) -> bool:
    """Central allow-list for role 'guardian'. Everything else under /api is forbidden for guardians."""
    return (path.startswith('/api/guardian/') or path in (
        '/api/workspace/season', '/api/frontend/session', '/api/frontend/public', '/api/auth/logout', '/api/auth/changes',
        '/api/auth/state', '/api/auth/telegram/intent/exchange', '/api/locale', '/api/theme'))
