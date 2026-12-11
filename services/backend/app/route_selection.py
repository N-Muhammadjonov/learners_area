"""Narrow HTTP route candidates using the first static API path segment."""
from fastapi.routing import APIRoute
from starlette.routing import BaseRoute, Route, Router
from starlette.types import Receive, Scope, Send


def api_segment(path: str) -> str:
    return path[5:].partition('/')[0] if path.startswith('/api/') else ''


def route_segment(route: BaseRoute) -> str:
    # A custom route or mount can match outside its declared path prefix.
    if type(route) is not Route and type(route) is not APIRoute:
        return ''
    group = api_segment(route.path)
    return '' if '{' in group else group


def index_api_routes(router: Router) -> None:
    """Keep Starlette's matcher and the original relative order in each group."""
    original_dispatch = router.middleware_stack
    if original_dispatch != router.app:
        return
    original_routes = router.routes
    route_count = len(original_routes)
    tagged_routes = [(route_segment(route), route) for route in original_routes]
    groups = {group for group, _ in tagged_routes if group}
    indexed = {
        group: Router(
            routes=[route for entry, route in tagged_routes if entry in ('', group)],
            redirect_slashes=router.redirect_slashes,
            default=router.default,
        )
        for group in groups
    }

    async def dispatch(scope: Scope, receive: Receive, send: Send) -> None:
        if (scope['type'] == 'http' and not scope.get('root_path')
                and router.routes is original_routes and len(original_routes) == route_count):
            target = indexed.get(api_segment(scope['path']))
            if target is not None:
                scope.setdefault('router', router)
                await target.app(scope, receive, send)
                return
        await original_dispatch(scope, receive, send)

    router.middleware_stack = dispatch
