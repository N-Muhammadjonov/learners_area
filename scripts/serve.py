"""Single-process Python application launcher. Assets are packaged with Python."""
import argparse
from collections.abc import Mapping
import os
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[1]
MAINTENANCE_DATABASE_URLS = (
    'ACADEMY_MIGRATION_DATABASE_URL',
    'PREPAID_MIGRATION_DATABASE_URL',
    'PAYMENTS_MIGRATION_DATABASE_URL',
    'BACKUP_DATABASE_URL',
    'RESTORE_DATABASE_URL',
)
MAINTENANCE_SECRETS = ('ACADEMY_BACKUP_KEY', 'BACKUP_R2_ACCESS_KEY_ID', 'BACKUP_R2_SECRET_ACCESS_KEY')


def load_environment():
    """Load literal dotenv values without executing a shell or expanding secrets."""
    original = set(os.environ)
    mode = os.environ.get('APP_ENV','development')
    for name in ('.env',f'.env.{mode}','.env.local',f'.env.{mode}.local'):
        file = ROOT/name
        if not file.is_file(): continue
        for line in file.read_text().splitlines():
            line = line.strip()
            if not line or line.startswith('#'): continue
            match = re.fullmatch(r'(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)',line)
            if not match: continue
            key,value = match.groups()
            if key in original: continue
            if value.startswith(('"',"'")):
                quote = value[0]
                if len(value)<2 or not value.endswith(quote):
                    raise ValueError(f'{name}: multiline or unmatched dotenv quote; set {key} in the host environment')
                value = value[1:-1]
                if quote=='"': value=value.replace('\\n','\n').replace('\\r','\r').replace('\\"','"')
            else:
                value = re.split(r'\s+#',value,maxsplit=1)[0].rstrip()
            os.environ[key] = value



def application_environment(environment: Mapping[str, str]) -> dict[str, str]:
    """Build the environment for the web process without its migration credentials."""
    result = dict(environment)
    runtime_dsn = result.pop('DATABASE_RUNTIME_URL', None)
    maintenance_dsns = {result.pop(key, None) for key in MAINTENANCE_DATABASE_URLS}
    maintenance_dsns.discard(None)
    for key in MAINTENANCE_SECRETS:
        result.pop(key, None)
    expected_role = result.get('DATABASE_EXPECTED_ROLE', '').strip()
    if runtime_dsn is not None:
        if not runtime_dsn.strip() or not expected_role:
            raise ValueError('DATABASE_RUNTIME_URL requires DATABASE_EXPECTED_ROLE')
        if runtime_dsn == result.get('DATABASE_URL'):
            raise ValueError('The runtime and migration database connections must be separate')
        result['DATABASE_URL'] = runtime_dsn
    if expected_role:
        if result.get('DATABASE_URL') in maintenance_dsns:
            raise ValueError('The runtime and migration database connections must be separate')
        result['DATABASE_EXPECTED_ROLE'] = expected_role
        # Both notification listeners use the checked runtime role.
        result.pop('AUTH_EVENTS_DATABASE_URL', None)
    return result


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--reload',action='store_true')
    parser.add_argument('--check',action='store_true')
    parser.add_argument('--prepared-environment', action='store_true', help=argparse.SUPPRESS)
    args = parser.parse_args()
    if not args.prepared_environment:
        load_environment()
    python = Path(os.environ.get('BACKEND_PYTHON',ROOT/'services/backend/.venv/bin/python'))
    if not python.is_absolute(): python=ROOT/python
    try:
        environment = application_environment(os.environ)
    except ValueError as exc:
        raise SystemExit(str(exc)) from None
    if environment != os.environ:
        # Replace the process environment as seen by the OS as well as Python.
        executable = str(python if python.exists() else Path(sys.executable))
        original_args = [arg for arg in sys.argv[1:] if arg != '--prepared-environment']
        os.execve(executable, [executable, __file__, '--prepared-environment', *original_args], environment)
    if python.exists() and Path(sys.executable).absolute()!=python.absolute():
        os.execv(str(python),[str(python),__file__,*sys.argv[1:]])
    sys.path.insert(0,str(ROOT/'services/backend'))
    from app.frontend_static import StaticFrontend
    if not StaticFrontend().build():
        raise SystemExit('Static frontend missing. Run python3 scripts/build_native_assets.py first.')
    if args.check:
        import app.asgi,asyncpg,bcrypt,reportlab,docx,jwt
        print('Python ASGI + allowlisted static frontend ready; no Node server required')
        return
    import uvicorn
    os.environ.setdefault('STORAGE_LOCAL_DIR',str(ROOT/'.data/uploads'))
    # One worker preserves the measured database/replica budget even if a host
    # supplies WEB_CONCURRENCY. Application admission reserves health capacity.
    uvicorn.run('app.asgi:application',app_dir=str(ROOT/'services/backend'),host=os.environ.get('HOST','127.0.0.1'),port=int(os.environ.get('PORT','8000')),reload=args.reload,workers=1,backlog=128,timeout_keep_alive=5,timeout_graceful_shutdown=30,access_log=False,proxy_headers=False,server_header=False)


if __name__=='__main__': main()
