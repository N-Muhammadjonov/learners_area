"""Restore the truncated Test 25 master after normal media authorization.

The source cuts off mid-sentence, then contains digital silence. The supplement
narrates the missing text from the supplied transcript. It replaces whole MP3
frames of the same byte length, preserving the original duration and seek table.
The same object is used for exam, review, practice and linked mock requests.
"""
import asyncio
import hashlib
from functools import lru_cache

from fastapi.responses import Response

from .listening_runtime import ROOT
from .step19_storage import head_object, read_object

KEY = 'listening/academic/test-25/full.mp3'
SIZE = 15594885
ORIGINAL = 'a0b24cebb4f08cd58ac89018c1edb997faac4d01595f26c1dea60dfa0ad8dac3'
RESTORED = '3cd42648673796b591a5dd96314da498a9671b809aff85213e9978358fa40dc4'
OFFSET = 15226558
_lock = asyncio.Lock()
_cached = None


@lru_cache(maxsize=1)
def ending():
    return (ROOT / 'test-25-ending.mp3').read_bytes()


def restore(data):
    if not data or len(data) != SIZE or hashlib.sha256(data).hexdigest() != ORIGINAL:
        return None
    audio = data[:OFFSET] + ending() + data[OFFSET + len(ending()):]
    if hashlib.sha256(audio).hexdigest() != RESTORED:
        raise ValueError('invalid_recording_supplement')
    return audio


async def recording():
    # Cache only the verified immutable master, never a user's access grant.
    # If the source is replaced, fall through to normal media delivery.
    global _cached
    info = await head_object(KEY)
    if not info or info['size'] != SIZE:
        return None
    tag = info.get('etag')
    async with _lock:
        if tag and _cached and _cached[0] == tag:
            return _cached[1]
        data = await read_object(KEY, 0, SIZE - 1)
        audio = await asyncio.to_thread(restore, data)
        if tag and audio:
            _cached = (tag, audio)
        return audio


async def response(req, head, private):
    from .step20_media_port import media_range

    audio = await recording()
    if audio is None:
        return None
    etag = '"' + RESTORED + '"'
    headers = {**private, 'Content-Type':'audio/mpeg', 'Accept-Ranges':'bytes', 'ETag':etag,
               'Content-Disposition':'inline; filename="full.mp3"'}
    header = req.headers.get('range') if not head and req.headers.get('if-range', etag) == etag else None
    span = media_range(header, SIZE) if header else None
    if header and not span:
        return Response(status_code=416, headers={**headers, 'Content-Range':f'bytes */{SIZE}'})
    if span:
        headers['Content-Range'] = f'bytes {span[0]}-{span[1]}/{SIZE}'
        return Response(audio[span[0]:span[1]+1], status_code=206, headers=headers)
    headers['Content-Length'] = str(SIZE)
    return Response(None if head else audio, headers=headers)


URL = '/api/resources/listening/academic/test-25/restored.mp3'


def playback_url(url):
    """Keep the archived source unchanged and select its narrated edition for playback."""
    if isinstance(url, str) and url.partition('?')[0] == '/api/resources/' + KEY:
        return URL + url[len('/api/resources/' + KEY):]
    return url


async def play(req):
    from fastapi import Request
    from . import step20_media_port as media

    # Ask the existing resource service for the exact original recording grant
    # on every request, including HEAD and ranges. Never cache a user's grant.
    check = Request({**req.scope, 'query_string':b'capability=1'})
    grant = await media.deliver(check, KEY, False)
    if grant.status_code != 200:
        return grant
    if req.query_params.get('capability') == '1':
        import json
        from fastapi.responses import JSONResponse
        return JSONResponse({**json.loads(grant.body), 'url':URL + '?stream=1'}, headers=media.PRIVATE)
    head = req.method == 'HEAD'
    restored = await response(req, head, media.PRIVATE)
    if restored is not None:
        return restored
    return await media.deliver(req, KEY, head)
