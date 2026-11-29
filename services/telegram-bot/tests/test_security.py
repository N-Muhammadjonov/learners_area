import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))

from html_text import esc
from middlewares.auth import allows


def test_html_escape_user_text():
    assert esc("<b>a&b</b>") == "&lt;b&gt;a&amp;b&lt;/b&gt;"
    assert "o'quvchi" in "o'quvchi"


def test_website_role_is_not_enough():
    assert allows({"isPrimaryOwner": False, "permissions": []}, "ADMISSIONS") is False
    assert allows({"isPrimaryOwner": False, "permissions": ["SUPPORT"]}, "ADMISSIONS") is False
    assert allows({"isPrimaryOwner": False, "permissions": ["ADMISSIONS"]}, "ADMISSIONS") is True
    assert allows({"isPrimaryOwner": True, "permissions": []}, "DANGEROUS_USER_DELETE") is True
    assert allows(None, "VIEW_USERS") is False


def test_webhook_mode_requires_secret(monkeypatch):
    monkeypatch.setenv("TELEGRAM_BOT_TOKEN", "token")
    monkeypatch.setenv("BOT_SERVICE_SECRET", "secret")
    monkeypatch.setenv("BOT_MODE", "webhook")
    monkeypatch.delenv("WEBHOOK_SECRET", raising=False)
    monkeypatch.delenv("WEBHOOK_BASE_URL", raising=False)
    from importlib import reload
    import config

    reloaded = reload(config)
    try:
        reloaded.config.require_webhook()
        raised = False
    except ValueError:
        raised = True
    assert raised


async def _private_contact_dispatch(chat_type, chat_id, monkeypatch):
    from datetime import datetime, timezone
    from unittest.mock import AsyncMock
    from aiogram.types import Chat, Message, User
    from middlewares import auth

    get_user = AsyncMock(return_value={})
    sync = AsyncMock()
    handler = AsyncMock()
    monkeypatch.setattr(auth.api_client, 'get_user', get_user)
    monkeypatch.setattr(auth.api_client, 'sync_contact', sync)
    event = Message(message_id=1, date=datetime.now(timezone.utc),
                    chat=Chat(type=chat_type, id=chat_id),
                    from_user=User(id=123, is_bot=False, first_name='Guest'), text='/start')
    await auth.AuthMiddleware()(handler, event, {})
    return get_user, sync, handler


def test_auth_middleware_keeps_contact_and_menu_private(monkeypatch):
    import asyncio

    for mock in asyncio.run(_private_contact_dispatch('group', -20, monkeypatch)):
        mock.assert_not_awaited()
    get_user, sync, handler = asyncio.run(_private_contact_dispatch('private', 123, monkeypatch))
    get_user.assert_awaited_once_with('123')
    assert sync.await_args.args[0]['chatId'] == '123'
    handler.assert_awaited_once()
