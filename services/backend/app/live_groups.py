"""Private, persistent study groups. A membership never grants access to a class."""
import json
import re
from datetime import datetime, timezone
from urllib.parse import quote

from fastapi import APIRouter, Request, Response, WebSocket
from . import group_voice
from . import main as core
from .live_classes_port import can_user_access_class, can_user_manage_class
from .rate_limit import RULES, async_counter

router = APIRouter(prefix="/api/live-groups")
RULES.setdefault("group_write", (45, 60))
RULES.setdefault("group_join", (12, 60))
SITE_CREATORS = ("teacher", "admin", "owner")
GROUP_STAFF = ("owner", "admin")
ACTIVE = (*GROUP_STAFF, "member")
MAX_FILE = 1536 * 1024
REACTIONS = ("👍", "❤️", "🔥", "👏", "😂", "🤔", "🎉", "👎", "✅", "🙏")
GROUP_FIELDS = """g.id,g.title,g.about,g.class_id,g.revision,g.topics,g.slow,g.broadcast,
    g.discoverable,g.topic_mode,CASE WHEN g.picture IS NOT NULL THEN g.picture_version END photo,
    g.media,g.approval,g.code,g.expires,m.role,m.muted,m.restricted,m.seen,m.sent_at"""


class Invalid(Exception):
    def __init__(self, reason="invalid", status=400):
        self.reason, self.status = reason, status


def check(condition, reason="invalid", status=400):
    if not condition:
        raise Invalid(reason, status)


def clean(value, limit, optional=False):
    check(isinstance(value, str))
    value = value.strip()
    check((optional or value) and len(value) <= limit and
          not re.search(r'[\x00-\x08\x0b-\x1f\u202a-\u202e\ud800-\udfff]', value))
    return value


def number(value):
    check(str(value).isascii() and str(value).isdigit() and len(str(value)) <= 18)
    return int(value)


def result(data, status=200):
    return core.j(data, status, headers=core.PRIVATE)


async def actor(req):
    user = await core.current_user(req, active=True)
    return user if user and user['role'] in ('owner', 'teacher', 'admin', 'student') else None


async def allowed(con, user, cid, manage=False):
    if not cid:
        return True
    row = await con.fetchrow("SELECT * FROM live_classes WHERE id=$1", cid)
    if not row:
        return False
    if manage:
        return can_user_manage_class(user, dict(row))
    return await can_user_access_class(con, user, dict(row))


async def member(con, user, gid, lock=False):
    sql = f"""SELECT {GROUP_FIELDS} FROM live_groups g JOIN live_group_members m ON m.gid=g.id
        WHERE g.id=$1 AND m.uid=$2""" + (" FOR UPDATE OF g,m" if lock else "")
    row = await con.fetchrow(sql, gid, user['id'])
    if row and row['role'] in ACTIVE and await allowed(con, user, row['class_id']):
        return row


@router.get("")
async def group_index(req: Request):
    user = await actor(req)
    if not user:
        return core.auth_error()
    uid = user["id"]
    db = await core.pool()
    async with db.acquire() as con:
        if "explore" in req.query_params:
            term = req.query_params["explore"].strip()[:70]
            public = await con.fetch("""SELECT g.id,g.title,g.class_id,g.about,
                    CASE WHEN g.picture IS NOT NULL THEN g.picture_version END photo,g.approval
                FROM live_groups g WHERE g.discoverable
                  AND NOT EXISTS (SELECT FROM live_group_members m WHERE m.gid=g.id AND m.uid=$1)
                  AND strpos(lower(g.title),lower($2))>0 ORDER BY g.updated DESC LIMIT 100""",uid,term)
            visible = []
            for row in public:
                if await allowed(con,user,row['class_id']):
                    visible.append(dict(id=str(row['id']),title=row['title'],about=row['about'],
                                        photo=row['photo'],approval=row['approval']))
            return result(dict(groups=visible))
        rows = await con.fetch("""SELECT g.id,g.title,g.class_id,m.role,m.muted,g.discoverable,
              CASE WHEN g.picture IS NOT NULL THEN g.picture_version END photo,
              (SELECT count(*) FROM (SELECT 1 FROM live_group_messages x
                 WHERE x.gid=g.id AND x.id>m.seen AND x.uid<>$1
                   AND x.id>coalesce((m.topic_seen->>x.topic)::bigint,0)
                 LIMIT 100) unseen) AS unread,
              last.body,last.sent,last.filename
            FROM live_group_members m JOIN live_groups g ON g.id=m.gid
            LEFT JOIN LATERAL (SELECT body,sent,filename FROM live_group_messages
                WHERE gid=g.id AND m.role<>'pending' ORDER BY id DESC LIMIT 1) last ON true
            WHERE m.uid=$1 AND m.role<>'banned' ORDER BY g.updated DESC LIMIT 100""", uid)
        groups, rights = [], {}
        for r in rows:
            cid = r['class_id']
            if cid not in rights:
                rights[cid] = await allowed(con, user, cid)
            if not rights[cid]:
                continue
            groups.append(dict(id=str(r['id']), title=r['title'], role=r['role'], muted=r['muted'],
                public=r['discoverable'],photo=r['photo'],
                unread=0 if r['role']=='pending' else r['unread'], preview=(r['body'] or r['filename'] or '')[:95],
                sent=r['sent'].isoformat() if r['sent'] else None, classId=str(cid) if cid else None))
        classes = []
        if user['role'] in ('owner','teacher','admin'):
            classes = [dict(id=str(r['id']), title=r['title']) for r in await con.fetch(
                """SELECT id,title FROM live_classes WHERE teacher_user_id=$1 OR $2
                    ORDER BY scheduled_at DESC LIMIT 100""", uid, user['role']=='owner')]
        return result(dict(groups=groups, classes=classes, me=str(uid), canCreate=user["role"] in SITE_CREATORS))


async def messages(con, gid, uid, params, scope):
    term = clean(params.get("q",""),100,True)
    mode = params.get("filter","")
    sender = core.uuid_value(params.get("sender"))
    before = number(params.get("before",0))
    items = await con.fetch("""SELECT x.id,x.uid,u.name,x.body,x.topic,x.sent,x.edited,x.pinned,
        x.options,x.closed,x.answer,x.filename,x.size,x.mime, p.id reply, left(p.body,125) excerpt,
        p.filename parent_file, a.name parent_name
        FROM live_group_messages x LEFT JOIN users u ON u.id=x.uid
        LEFT JOIN live_group_messages p ON p.id=x.reply AND p.gid=x.gid AND ($4::text IS NULL OR p.topic=x.topic)
        LEFT JOIN users a ON a.id=p.uid
        WHERE x.gid=$1 AND ($2::bigint=0 OR x.id<$2)
          AND ($3='' OR strpos(lower(x.body||' '||coalesce(x.filename,'')),lower($3))>0)
          AND ($4::text IS NULL OR x.topic=$4) AND ($5::uuid IS NULL OR x.uid=$5)
          AND CASE $6::text WHEN 'pinned' THEN x.pinned WHEN 'media' THEN x.size>0
              WHEN 'polls' THEN x.options IS NOT NULL
              WHEN 'saved' THEN EXISTS(SELECT 1 FROM live_group_actions WHERE mid=x.id AND uid=$7 AND saved)
              ELSE true END
        ORDER BY x.id DESC LIMIT 41""", gid,before,term,scope,sender,mode,uid)
    flags = {}
    if items:
        for a in await con.fetch("""SELECT mid, reaction, vote, count(*) AS total,
                bool_or(uid=$2) mine, bool_or(uid=$2 AND saved) saved
                FROM live_group_actions WHERE mid=ANY($1::bigint[]) GROUP BY mid,reaction,vote""",
                [r['id'] for r in items[:40]],uid):
            flags.setdefault(a['mid'],[]).append(a)
    out = []
    for r in reversed(items[:40]):
        reactions, saved, my_reaction, my_vote = {},False,None,None
        votes = [0 for _ in r['options'] or []]
        for a in flags.get(r['id'],[]):
            if a['reaction']:
                reactions[a['reaction']] = reactions.get(a['reaction'],0)+a['total']
            if a['vote'] is not None:
                votes[a['vote']] += a['total']
            if a['mine']:
                my_reaction,my_vote,saved = a['reaction'],a['vote'],a['saved']
        poll = None
        if votes:
            poll = dict(options=r['options'],votes=votes,choice=my_vote,closed=r['closed'],
                quiz=r['answer'] is not None,
                answer=r['answer'] if r['closed'] or my_vote is not None else None)
        out.append(dict(id=str(r['id']), user=str(r['uid']), name=r['name'], body=r['body'],
            topic=r['topic'], sent=r['sent'].isoformat(), edited=bool(r['edited']),pinned=r['pinned'],
            poll=poll, reactions=reactions, mine=my_reaction,saved=saved,
            file=dict(name=r['filename'],size=r['size'],mime=r['mime']) if r['size'] else None,
            reply=dict(id=str(r['reply']),name=r['parent_name'],text=r['excerpt'] or r['parent_file']) if r['reply'] else None))
    return dict(messages=out,more=len(items)>40)


@router.get("/{gid}")
async def group_thread(req: Request, gid: str):
    user = await actor(req)
    if not user:
        return core.auth_error()
    gid,uid = core.uuid_value(gid),user['id']
    params = req.query_params
    db = await core.pool()
    async with db.acquire() as con, con.transaction(isolation="repeatable_read", readonly=True):
        g = await member(con,user,gid)
        if not g:
            return result({"error":"no_access"},404)
        # Explicit topic='' selects General. Old clients omitting the topic
        # still get the full archive, as do standard groups.
        scope = params.get('topic') if g['topic_mode'] else None
        if scope and scope not in g['topics']:
            return result({"error":"invalid"},400)
        typing = [r['name'] for r in await con.fetch("""SELECT u.name FROM live_group_members m
            JOIN users u ON u.id=m.uid WHERE gid=$1 AND uid<>$2 AND typing_until>now()
            AND m.role IN ('owner','admin','member') AND ($3::text IS NULL OR typing_topic=$3)
            LIMIT 3""",gid,uid,scope)]
        voice = group_voice.snapshot(gid)
        if str(g['revision']) == params.get("rev"):
            return result(dict(unchanged=True,typing=typing,voice=voice))
        try:
            page = await messages(con,gid,uid,params,scope)
        except Invalid:
            return result({"error":"invalid"},400)
        if params.get('before'):
            return result(page)
        admin = g['role'] in GROUP_STAFF
        members = [dict(id=str(r['uid']),name=r['name'],role=r['role'],restricted=r['restricted'],
                        photo=r['photo'].isoformat() if r['photo'] else None)
            for r in await con.fetch("""SELECT uid,u.name,m.role,m.restricted,
                (SELECT updated_at FROM user_profile_photos WHERE user_id=m.uid) photo FROM live_group_members m
                JOIN users u ON u.id=m.uid WHERE gid=$1 AND ($2 OR m.role IN ('owner','admin','member'))
                ORDER BY CASE m.role WHEN 'owner' THEN 1 WHEN 'admin' THEN 2 ELSE 3 END,u.name""",gid,admin)]
        pins = await con.fetch("""SELECT id,left(body,140) AS body,filename FROM live_group_messages
            WHERE gid=$1 AND pinned AND ($2::text IS NULL OR topic=$2) ORDER BY id""",gid,scope)
        pin = pins[-1] if pins else None
        unread = []
        if g['topic_mode']:
            unread = [dict(topic=r['topic'],count=r['n']) for r in await con.fetch("""
                SELECT t.topic, n FROM live_group_members m
                CROSS JOIN unnest($3::text[]) t(topic)
                CROSS JOIN LATERAL (SELECT count(*) AS n FROM (
                    SELECT 1 FROM live_group_messages x WHERE x.gid=m.gid AND x.topic=t.topic
                    AND x.id>greatest(m.seen,(m.topic_seen->>t.topic)::bigint)
                    AND x.uid<>m.uid LIMIT 100) pending) tally
                WHERE m.gid=$1 AND m.uid=$2 AND n>0""",gid,uid,['',*g['topics']])]
        return result(dict(**page, id=str(gid), title=g['title'],about=g['about'],role=g['role'],
            rev=str(g['revision']),members=members,topicUnread=unread,topics=g['topics'] if g['topic_mode'] else [],typing=typing,
            public=g['discoverable'],topicMode=g['topic_mode'],photo=g['photo'],voice=voice,
            pins=[dict(id=str(r['id']),text=r['body'] or r['filename']) for r in pins],
            code=str(g['code']) if admin else None,expires=g['expires'].isoformat() if admin and g['expires'] else None,
            slow=g['slow'],media=g['media'],broadcast=g['broadcast'],approval=g['approval'],
            muted=g['muted'],restricted=g['restricted'],classId=str(g['class_id']) if g['class_id'] else None,
            pin=dict(id=str(pin['id']),text=pin['body'] or pin['filename']) if pin else None))


@router.get("/{gid}/photo")
async def group_photo(req: Request, gid: str):
    user = await actor(req)
    if not user:
        return core.auth_error()
    db = await core.pool()
    async with db.acquire() as con:
        row = await con.fetchrow("""SELECT g.class_id,g.picture,g.picture_mime FROM live_groups g
            LEFT JOIN live_group_members m ON m.gid=g.id AND m.uid=$2
            WHERE g.id=$1 AND g.picture IS NOT NULL AND
            (m.role IN ('owner','admin','member','pending') OR (m.role IS NULL AND g.discoverable))""",
            core.uuid_value(gid),user['id'])
        if row and await allowed(con,user,row["class_id"]):
            return Response(row['picture'],media_type=row['picture_mime'],headers=core.PRIVATE)
    return result({"error":"no_access"},404)


@router.websocket("/{gid}/voice")
async def group_call(ws: WebSocket, gid: str):
    await group_voice.serve(ws,core.uuid_value(gid),member)


@router.get("/{gid}/files/{mid}")
async def group_file(req: Request, gid: str, mid: str):
    user = await actor(req)
    if not user:
        return core.auth_error()
    gid = core.uuid_value(gid)
    db = await core.pool()
    async with db.acquire() as con:
        if await member(con,user,gid) and re.fullmatch(r'[0-9]{1,18}',mid):
            row = await con.fetchrow("""SELECT filename,mime,content FROM live_group_messages
                WHERE gid=$1 AND id=$2 AND size>0""",gid,int(mid))
            if row:
                inline = row['mime'].startswith(('image/','audio/','video/'))
                view = 'inline' if inline and not req.query_params.get('download') else 'attachment'
                return Response(row['content'],media_type=row['mime'],headers={
                    **core.PRIVATE,"Content-Disposition":view+"; filename*=UTF-8''"+quote(row['filename'],safe=''),
                    "X-Content-Type-Options":"nosniff","Content-Security-Policy":"default-src 'none'; sandbox"})
    return result({"error":"no_access"},404)


async def create_or_join(con, user, body):
    uid = user["id"]
    site_role = await con.fetchval("SELECT role FROM users WHERE id=$1 FOR UPDATE",uid)
    count = await con.fetchval("SELECT count(*) FROM live_group_members WHERE uid=$1 AND role<>'banned'",uid)
    if body["action"] == "create":
        check(site_role in SITE_CREATORS,'no_access',403)
        maximum = 50
        owned = await con.fetchval("SELECT count(*) FROM live_groups WHERE creator=$1",uid)
        check(owned < maximum and count<100, 'limit',409)
        cid = core.uuid_value(body.get("classId"))
        if body.get("classId"):
            check(cid and await allowed(con,user,cid,manage=True),'no_access',403)
        title,about = clean(body.get("title"),70),clean(body.get("about",""),400,True)
        public,topics,approval = body.get('public',False),body.get('topicMode',False),body.get('approval',True)
        check(all(type(flag) is bool for flag in (public,topics,approval)))
        gid = await con.fetchval("""INSERT INTO live_groups(creator,title,about,class_id,discoverable,topic_mode,approval)
            VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id""",uid,title,about,cid,public,topics,approval)
        role = 'owner'
    else:
        if body.get("publicId"):
            row = await con.fetchrow("""SELECT id,approval,class_id FROM live_groups
                WHERE id=$1 AND discoverable FOR UPDATE""",core.uuid_value(body["publicId"]))
        else:
            row = await con.fetchrow("""SELECT id,approval,class_id FROM live_groups
                WHERE code=$1 AND (expires IS NULL OR expires>now()) FOR UPDATE""",core.uuid_value(body.get("code")))
        check(row and await allowed(con,user,row['class_id']),"bad_invite",404)
        gid = row['id']
        prior = await con.fetchval("SELECT role FROM live_group_members WHERE gid=$1 AND uid=$2",gid,uid)
        check(prior!='banned',"bad_invite",404)
        if prior:
            return dict(id=str(gid),role=prior)
        check(count<100 and await con.fetchval("SELECT count(*) FROM live_group_members WHERE gid=$1",gid)<500,'limit',409)
        role = 'pending' if row['approval'] else 'member'
    await con.execute("INSERT INTO live_group_members(gid,uid,role) VALUES($1,$2,$3)",gid,uid,role)
    await bump(con,gid)
    return dict(id=str(gid),role=role)


async def bump(con,gid):
    await con.execute("UPDATE live_groups SET revision=revision+1,updated=now() WHERE id=$1",gid)


async def moderation(con,g,uid,b):
    action,gid = b['action'],g['id']
    owner = g['role']=='owner'
    if action=='leave':
        check(not owner,"owner",403)
        await con.execute("DELETE FROM live_group_members WHERE gid=$1 AND uid=$2",gid,uid)
        return
    check(g['role'] in GROUP_STAFF, 'no_access',403)
    if action=='destroy':
        check(owner and b.get('confirm')==g['title'],'no_access',403)
        await con.execute("DELETE FROM live_groups WHERE id=$1",gid)
    elif action=='invite':
        days = b.get("days",0)
        check(type(days)==int and days in (0,1,7,30))
        await con.execute("""UPDATE live_groups SET code=gen_random_uuid(),
            expires=CASE WHEN $2::integer=0 THEN NULL ELSE now()+$2*interval '1 day' END WHERE id=$1""",gid,days)
    elif action=='topic':
        check(g['topic_mode'],'no_access',403)
        topic = clean(b.get('topic'),44)
        check(len(g['topics'])<24 and topic.casefold() not in {t.casefold() for t in g['topics']})
        await con.execute("UPDATE live_groups SET topics=array_append(topics,$2) WHERE id=$1",gid,topic)
    elif action=='settings':
        check(all(type(b.get(k))==bool for k in ('approval','broadcast','media')))
        check(type(b.get('slow'))==int and b['slow'] in (0,10,30,60,300))
        public,topics = b.get('public',g['discoverable']),b.get('topicMode',g['topic_mode'])
        check(type(public) is bool and type(topics) is bool)
        await con.execute("""UPDATE live_groups SET title=$2,about=$3,approval=$4,broadcast=$5,
            media=$6,slow=$7,discoverable=$8,topic_mode=$9 WHERE id=$1""",gid,clean(b.get("title"),70),clean(b.get("about",""),400,True),
            b["approval"],b["broadcast"],b["media"],b["slow"],public,topics)
    else:
        target = core.uuid_value(b.get("target"))
        check(target and str(target)!=str(uid))
        prior = await con.fetchval("SELECT role FROM live_group_members WHERE gid=$1 AND uid=$2 FOR UPDATE",gid,target)
        check(prior and prior!='owner' and (owner or prior!='admin'),'no_access',403)
        if action in ('remove','reject','unban'):
            check(prior in {'remove':('admin','member'),'reject':('pending',),'unban':('banned',)}[action])
            await con.execute("DELETE FROM live_group_members WHERE gid=$1 AND uid=$2",gid,target)
        elif action in ('restrict','allow'):
            check(prior=='member')
            await con.execute("""UPDATE live_group_members SET restricted=$3,typing_until=NULL
                WHERE gid=$1 AND uid=$2""",gid,target,action=='restrict')
        else:
            changes = {'approve':('pending','member'),'promote':('member','admin'),'demote':('admin','member'),
                       'transfer':('admin','owner'),'ban':('member','banned')}
            check(action in changes and prior==changes[action][0])
            check(owner or action in ('approve','ban'),'no_access',403)
            if action=='transfer':
                check(not g['class_id'],'no_access',403)
                await con.execute("UPDATE live_groups SET creator=$2 WHERE id=$1",gid,target)
                await con.execute("UPDATE live_group_members SET role='admin' WHERE gid=$1 AND uid=$2",gid,uid)
            await con.execute("""UPDATE live_group_members SET role=$3,restricted=false,typing_until=NULL
                WHERE gid=$1 AND uid=$2""",gid,target,changes[action][1])


def attachment(name, data):
    """Allow only small, recognizable media. Documents always download as attachments."""
    check(0<len(data)<=MAX_FILE,"file_size",413)
    name = clean(name,120)
    check('/' not in name and '\\' not in name)
    ext = name.rsplit('.',1)[-1].lower()
    types = {'jpg':('image/jpeg',b'\xff\xd8\xff'),'jpeg':('image/jpeg',b'\xff\xd8\xff'),
             'png':('image/png',b'\x89PNG\r\n\x1a\n'),'gif':('image/gif',b'GIF8'),
             'pdf':('application/pdf',b'%PDF-'),'webm':('audio/webm',b'\x1aE\xdf\xa3'),
             'ogg':('audio/ogg',b'OggS'),'mp3':('audio/mpeg',(b'ID3',b'\xff\xfb',b'\xff\xf3',b'\xff\xf2'))}
    if ext in ('m4a','mp4') and data[4:8]==b'ftyp':
        return name,('audio/mp4' if ext=='m4a' else 'video/mp4'),data
    if ext=='webp' and data[:4]==b'RIFF' and data[8:12]==b'WEBP':
        return name,'image/webp',data
    check(ext in types and data.startswith(types[ext][1]),'file_type')
    return name,types[ext][0],data


async def send(con,g,uid,b,file):
    gid = g['id']
    client = core.uuid_value(b.get('clientId'))
    check(client)
    if await con.fetchval("SELECT id FROM live_group_messages WHERE gid=$1 AND uid=$2 AND client_id=$3",gid,uid,client):
        return
    if g['role'] not in GROUP_STAFF and g['sent_at']:
        wait = (datetime.now(timezone.utc)-g['sent_at']).total_seconds()
        check(wait>=g['slow'],'slow',429)
    text = clean(b.get('body',''),3000,bool(file))
    topic = clean(b.get('topic',''),44,True)
    check(not topic or (g['topic_mode'] and topic in g['topics']))
    options,answer = b.get('options'),b.get('answer')
    if options is not None:
        check(not file and isinstance(options,list) and 2<=len(options)<=10)
        options = [clean(x,100) for x in options]
        check(len({s.casefold() for s in options})==len(options))
    if answer is not None:
        check(options and type(answer)==int and 0<=answer<len(options))
    reply = number(b['reply']) if b.get('reply') else None
    if reply:
        parent = await con.fetchval("SELECT topic FROM live_group_messages WHERE gid=$1 AND id=$2",gid,reply)
        check(parent is not None)
        if g['topic_mode']:
            if 'topic' not in b:
                topic = parent
            check(topic==parent)
    name,mime,data = file or (None,None,None)
    if file:
        check(g['media'] or g['role'] in GROUP_STAFF,'no_access',403)
        await con.execute("SELECT pg_advisory_xact_lock(hashtext('group-files'),hashtext($1))",str(uid))
        used = await con.fetchval("SELECT coalesce(sum(size),0) FROM live_group_messages WHERE uid=$1 AND size>0",uid)
        check(used+len(data)<=32*1024*1024,'limit',409)
    mid = await con.fetchval("""INSERT INTO live_group_messages
        (gid,uid,client_id,body,topic,reply,options,answer,filename,mime,size,content)
        VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING id""",
        gid,uid,client,text,topic,reply,options,answer,name,mime,len(data or b''),data)
    await con.execute("""UPDATE live_group_members SET sent_at=clock_timestamp(),typing_until=NULL,
        seen=CASE WHEN $4 THEN seen ELSE $3 END,
        topic_seen=CASE WHEN $4 THEN jsonb_set(topic_seen,ARRAY[$5::text],to_jsonb($3::bigint))
                        ELSE topic_seen END WHERE gid=$1 AND uid=$2""",gid,uid,mid,g['topic_mode'],topic)


async def interact(con,g,uid,b):
    action,gid,mid = b['action'],g['id'],number(b.get('message'))
    m = await con.fetchrow("""SELECT id,uid,options,answer,closed,size
        FROM live_group_messages WHERE gid=$1 AND id=$2""",gid,mid)
    check(m,'missing',404)
    author = str(m['uid'])==str(uid)
    manager = g['role'] in GROUP_STAFF
    if action=='delete':
        check(author or manager,'no_access',403)
        await con.execute("DELETE FROM live_group_messages WHERE id=$1",mid)
    elif action=='edit':
        check(author and not m['options'],'no_access',403)
        await con.execute("UPDATE live_group_messages SET body=$2,edited=now() WHERE id=$1",
                          mid,clean(b.get("body"),3000,m['size']>0))
    elif action=='pin':
        check(manager,'no_access',403)
        await con.execute("UPDATE live_group_messages SET pinned=NOT pinned WHERE id=$1",mid)
    elif action=='close':
        check((manager or author) and m['options'],'no_access',403)
        await con.execute("UPDATE live_group_messages SET closed=true WHERE id=$1",mid)
    elif action=='save':
        await con.execute("""INSERT INTO live_group_actions(mid,uid,saved) VALUES($1,$2,true)
            ON CONFLICT(mid,uid) DO UPDATE SET saved=NOT live_group_actions.saved""",mid,uid)
    elif action=='react':
        check(b.get('emoji') in REACTIONS)
        await con.execute("""INSERT INTO live_group_actions(mid,uid,reaction) VALUES($1,$2,$3)
            ON CONFLICT(mid,uid) DO UPDATE SET reaction=CASE WHEN live_group_actions.reaction=$3
                THEN NULL ELSE $3 END""",mid,uid,b['emoji'])
    elif action=='vote':
        vote = b.get('choice')
        check(m['options'] and not m['closed'] and type(vote)==int and 0<=vote<len(m['options']))
        changed = await con.fetchval("""INSERT INTO live_group_actions(mid,uid,vote) VALUES($1,$2,$3)
            ON CONFLICT(mid,uid) DO UPDATE SET vote=$3 WHERE live_group_actions.vote IS NULL
            OR $4 RETURNING 1""",mid,uid,vote,m['answer'] is None)
        check(changed,'already_voted',409)
    else:
        raise Invalid()


async def set_photo(con,gid,file):
    _,mime,data = file or (None,None,None)
    if file:
        check(mime in ('image/jpeg','image/png'),'file_type')
        check(len(data)<=307200,'file_size',413)
    await con.execute("""UPDATE live_groups SET picture=$2,picture_mime=$3,
        picture_version=picture_version+1 WHERE id=$1""",gid,data,mime)


async def mark_read(con,g,uid,mid,topic):
    """The caller has locked the membership. Never move a cursor backwards."""
    if mid<=g['seen']:
        return
    gid = g['id']
    if g['topic_mode'] and topic is not None:
        check(isinstance(topic,str) and (topic=='' or topic in g['topics']))
        await con.execute("""UPDATE live_group_members SET
            topic_seen=jsonb_set(topic_seen,ARRAY[$4::text],to_jsonb($3::bigint))
            WHERE gid=$1 AND uid=$2 AND coalesce((topic_seen->>$4)::bigint,0)<$3
            AND EXISTS(SELECT 1 FROM live_group_messages WHERE gid=$1 AND id=$3 AND topic=$4)""",
            gid,uid,mid,topic)
    else:
        await con.execute("""UPDATE live_group_members SET seen=$3 WHERE gid=$1 AND uid=$2 AND seen<$3
            AND EXISTS(SELECT 1 FROM live_group_messages WHERE gid=$1 AND id=$3)""",gid,uid,mid)


async def command(con,user,body,file):
    action,uid = body.get('action'),user['id']
    check(isinstance(action,str) and (not file or action in ('send','photo','create')))
    if action in ('create','join'):
        created = await create_or_join(con,user,body)
        if file:
            await set_photo(con,core.uuid_value(created['id']),file)
        return created
    gid = core.uuid_value(body.get('id'))
    if action=='cancel':
        # Only a pending request may be withdrawn. Never remove an approved membership.
        check(await con.fetchval("SELECT id FROM live_groups WHERE id=$1 FOR UPDATE",gid),'missing',404)
        removed = await con.fetchval("""DELETE FROM live_group_members WHERE uid=$1 AND gid=$2
            AND role='pending' RETURNING 1""",uid,gid)
        check(removed,'missing',409)
        await bump(con,gid)
        return {}
    g = await member(con,user,gid,lock=True)
    check(g,'no_access',404)
    if action in ('send','edit','typing'):
        check(not g['restricted'] and (not g['broadcast'] or g['role'] in GROUP_STAFF),'read_only',403)
    if action=='typing':
        topic = clean(body.get('topic',''),44,True)
        check(not topic or (g['topic_mode'] and topic in g['topics']))
        await con.execute("""UPDATE live_group_members SET typing_until=now()+interval '6 seconds',
            typing_topic=$3 WHERE gid=$1 AND uid=$2""",gid,uid,topic)
        return {}
    if action=='read':
        await mark_read(con,g,uid,number(body.get("message")),body.get("topic"))
        return {}
    if action=='photo':
        check(g['role'] in GROUP_STAFF,'no_access',403)
        check(file or body.get('remove') is True)
        await set_photo(con,gid,file)
    elif action=='mute':
        await con.execute("UPDATE live_group_members SET muted=NOT muted WHERE gid=$1 AND uid=$2",gid,uid)
    elif action=='send':
        await send(con,g,uid,body,file)
    elif action in ('edit','delete','pin','close','react','vote','save'):
        check(not g['restricted'] or action in ('save','delete'),'read_only',403)
        await interact(con,g,uid,body)
    else:
        await moderation(con,g,uid,body)
    await bump(con,gid)
    return {}


@router.post("")
async def group_action(req: Request):
    user = await actor(req)
    if not user:
        return core.auth_error()
    try:
        file = None
        if req.headers.get('content-type','').startswith('multipart/form-data'):
            async with req.form(max_files=1,max_fields=1,max_part_size=24576) as form:
                item = form.get('file')
                check(getattr(item,'filename',None),'file_type')
                file = attachment(item.filename,await item.read(MAX_FILE+1))
                try:
                    body = json.loads(form.get('data',''))
                except (ValueError,TypeError,RecursionError):
                    raise Invalid() from None
        else:
            body = await core.payload(req)
        check(isinstance(body,dict))
        rule = 'group_join' if body.get('action') in ('create','join') else 'group_write'
        if await async_counter(rule,str(user['id']),True):
            raise Invalid('limit',429)
        db = await core.pool()
        async with db.acquire() as con, con.transaction():
            data = await command(con,user,body,file)
        if body['action'] in ('remove','ban','restrict','demote','leave','destroy','transfer'):
            target = body.get('target') if body['action'] in ('remove','ban','restrict','demote') else user['id']
            group_voice.revoke(core.uuid_value(body.get("id")),None if body['action']=='destroy' else core.uuid_value(target))
        return result(dict(ok=True,**data))
    except Invalid as e:
        return result({"error":e.reason},e.status)
