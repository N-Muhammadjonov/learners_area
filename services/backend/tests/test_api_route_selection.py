from unittest.mock import patch

import httpx
import pytest
from fastapi import Depends, FastAPI, HTTPException, Request

from app.route_selection import index_api_routes


def fixture_app() -> FastAPI:
    app = FastAPI()

    async def require_session(request: Request) -> None:
        if request.headers.get('x-session') != 'fixture':
            raise HTTPException(401, 'missing session')

    @app.get('/api/{section}/{item:int}')
    async def dynamic(section: str, item: int) -> dict:
        return {'route': 'dynamic', 'section': section, 'item': item}

    @app.get('/api/notes/42')
    async def ordered() -> dict:
        return {'route': 'static'}

    @app.get('/api/notes/open', dependencies=[Depends(require_session)])
    async def protected(request: Request) -> dict:
        return {'url': str(request.url_for('other_group'))}

    @app.get('/api/other/ready', name='other_group')
    async def other() -> dict:
        return {'ready': True}

    return app


@pytest.mark.asyncio
@pytest.mark.parametrize('root_path', ['', '/mount'])
async def test_index_keeps_matching_dependencies_and_redirects(root_path: str) -> None:
    original = fixture_app()
    indexed = fixture_app()
    index_api_routes(indexed.router)
    checks = (
        ('GET', '/api/notes/42', {}, 200),
        ('GET', '/api/notes/open', {}, 401),
        ('GET', '/api/notes/open', {'x-session': 'fixture'}, 200),
        ('GET', '/api/notes/open/', {}, 307),
        ('POST', '/api/notes/open', {}, 405),
        ('GET', '/api/notes/missing', {}, 404),
        ('GET', '/api/unknown/23', {}, 200),
        ('GET', '/openapi.json', {}, 200),
    )
    async with (
        httpx.AsyncClient(transport=httpx.ASGITransport(app=original, root_path=root_path),
                          base_url='https://fixture.test') as original_client,
        httpx.AsyncClient(transport=httpx.ASGITransport(app=indexed, root_path=root_path),
                          base_url='https://fixture.test') as indexed_client,
    ):
        for method, path, headers, expected_status in checks:
            before = await original_client.request(method, root_path + path, headers=headers)
            after = await indexed_client.request(method, root_path + path, headers=headers)
            assert after.status_code == before.status_code == expected_status
            assert after.content == before.content
            assert after.headers == before.headers


@pytest.mark.asyncio
async def test_index_skips_routes_in_other_api_groups() -> None:
    app = fixture_app()
    index_api_routes(app.router)
    notes_route = next(route for route in app.routes if getattr(route, 'path', None) == '/api/notes/open')

    with patch.object(notes_route, 'matches', wraps=notes_route.matches) as attempted:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),
                                     base_url='https://fixture.test') as client:
            response = await client.get('/api/other/ready')
    assert response.json() == {'ready': True}
    attempted.assert_not_called()


@pytest.mark.asyncio
async def test_index_respects_routes_registered_after_startup() -> None:
    app = fixture_app()
    index_api_routes(app.router)

    @app.get('/api/notes/new')
    async def new_route() -> dict:
        return {'added': True}

    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url='https://fixture.test') as client:
        response = await client.get('/api/notes/new')
    assert response.json() == {'added': True}
