"""Live audio on the same single-worker ASGI service as Live Partner.

No recordings, SDP or user network addresses are shared. Each incoming 40 ms
frame is sent only to the other authenticated sockets in that group.
"""
from __future__ import annotations

import asyncio
import json
import time
from dataclasses import dataclass, field

from fastapi import WebSocket, WebSocketDisconnect

from . import main as core
from .live_classes_port import _authenticate_ws, _check_ws_origin

LIMIT = 16
MANAGERS = ('owner', 'admin')  # group membership roles only
ROOMS = {}


@dataclass(eq=False)
class Peer:
    uid: object
    name: str
    role: str
    channel: int
    muted: bool = True
    queue: asyncio.Queue = field(default_factory=lambda: asyncio.Queue(maxsize=80))

    def push(self, packet):
        if self.queue.full():
            self.queue.get_nowait()
        self.queue.put_nowait(packet)


def snapshot(gid):
    return [dict(id=str(p.uid), name=p.name, channel=p.channel, muted=p.muted)
            for p in ROOMS.get(gid, {}).values()]


def notify(gid):
    update = json.dumps(dict(people=snapshot(gid)))
    for p in ROOMS.get(gid, {}).values():
        p.push(update)


def revoke(gid, uid):
    room = ROOMS.get(gid)
    if not room:
        return
    peer = room.pop(uid, None)
    if peer:
        peer.push(None)
    if uid is None or not any(p.role in MANAGERS for p in room.values()):
        ROOMS.pop(gid, None)
        for p in room.values():
            p.push(None)
        room.clear()
    else:
        notify(gid)


async def authorize(ws, gid, member):
    user = await _authenticate_ws(ws)
    if not user or user['role'] not in ('student','teacher','admin','owner'):
        return None
    db = await core.pool()
    async with db.acquire() as con:
        row = await member(con,user,gid)
    if row and not row['restricted']:
        return user['id'], user['name'], row['role']


async def serve(ws: WebSocket, gid, member):
    if not gid or not ws.headers.get("origin") or not _check_ws_origin(ws):
        return await ws.close(code=4403)
    identity = await authorize(ws,gid,member)
    if not identity:
        return await ws.close(code=4403)
    uid,name,role = identity
    await ws.accept()
    start = ws.query_params.get('start')=='1'
    room = ROOMS.get(gid)
    if (start and role not in MANAGERS) or (not room and not start):
        return await ws.close(code=4403)
    if room and (uid in room or len(room)>=LIMIT):
        return await ws.close(code=4409)
    room = ROOMS.setdefault(gid,{})
    used = {p.channel for p in room.values()}
    peer = Peer(uid,name,role,next(i for i in range(LIMIT) if i not in used))
    room[uid] = peer
    notify(gid)

    async def writer():
        while True:
            packet = await peer.queue.get()
            if packet is None or room.get(uid) is not peer:
                return
            async with asyncio.timeout(3):
                if isinstance(packet,str):
                    await ws.send_text(packet)
                else:
                    await ws.send_bytes(packet)

    async def check_session():
        while True:
            await asyncio.sleep(5)
            async with asyncio.timeout(4):
                current = await authorize(ws,gid,member)
            if not current or current[0]!=uid or current[2]!=role:
                return

    async def receiver():
        count,window = 0,time.monotonic()
        while room.get(uid) is peer:
            event = await ws.receive()
            if event['type']=='websocket.disconnect' or room.get(uid) is not peer:
                return
            now = time.monotonic()
            if now-window>=1:
                count,window=0,now
            count+=1
            if count>45:
                return
            packet = event.get('bytes')
            if packet is not None:
                if len(packet)!=1280:
                    return
                if not peer.muted:
                    frame=bytes((peer.channel,0))+packet
                    for other in room.values():
                        if other is not peer:
                            other.push(frame)
                continue
            action = event.get('text')
            if action=='end' and role in MANAGERS:
                revoke(gid,None)
                return
            if action in ('mute','speak') and peer.muted!=(action=='mute'):
                peer.muted = action=='mute'
                notify(gid)

    tasks=[asyncio.create_task(task()) for task in (receiver,writer,check_session)]
    try:
        await asyncio.wait(tasks,return_when=asyncio.FIRST_COMPLETED)
    finally:
        if room.get(uid) is peer:
            revoke(gid,uid)
        for t in tasks:
            t.cancel()
        await asyncio.gather(*tasks,return_exceptions=True)
        try:
            await ws.close()
        except (WebSocketDisconnect,RuntimeError,OSError):
            pass
