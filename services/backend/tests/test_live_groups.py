"""Study group API through the real ASGI, user sessions and disposable PostgreSQL."""
import asyncio
import json
from uuid import uuid4

import pytest
from test_academy_learning_journey import create_actor, journey, request

API = '/api/live-groups'


async def post(client, user, action, gid=None, status=200, **args):
    return await request(client,user,'POST',API,status,json=dict(action=action,id=gid,**args))


async def thread(client, user, gid, suffix='', status=200):
    return await request(client,user,'GET',API+'/'+gid+suffix,status)


@pytest.mark.asyncio
async def test_groups_are_private_and_recheck_membership(journey):
    db,c = journey
    a = await create_actor(db,'Group lead','teacher')
    b = await create_actor(db,'Classmate','student')
    uid = str(b['id'])
    assert (await c.get(API)).status_code==401
    gid = (await post(c,a,'create',title='Reading',topicMode=True))['id']
    assert (await request(c,a,'GET',API))['groups'][0]['title']=='Reading'
    invite = (await thread(c,a,gid))['code']
    await thread(c,b,gid,status=404)
    await post(c,a,'invite',gid,days=7)
    await post(c,b,'join',status=404,code=invite)
    code = (await thread(c,a,gid))['code']
    assert (await post(c,b,'join',code=code))['role']=='pending'
    await thread(c,b,gid,status=404)
    await post(c,b,'cancel',gid)
    assert not (await request(c,b,'GET',API))['groups']
    assert (await post(c,b,'join',code=code))['role']=='pending'
    await post(c,a,'approve',gid,target=uid)
    assert not (await thread(c,b,gid))['code']
    await post(c,b,'promote',gid,403,target=str(a['id']))
    await post(c,a,'promote',gid,target=uid)
    await post(c,b,'topic',gid,topic='Mock 2')
    await post(c,a,'demote',gid,target=uid)
    await post(c,a,'restrict',gid,target=uid)
    await post(c,b,'send',gid,403,body='No',clientId=str(uuid4()))
    await post(c,a,'allow',gid,target=uid)
    await post(c,a,'settings',gid,title='Read',media=True,broadcast=False,approval=False,slow=60)
    await post(c,b,'send',gid,body='Yes',clientId=str(uuid4()))
    await post(c,b,'send',gid,429,body='Too fast',clientId=str(uuid4()))
    await post(c,a,'ban',gid,target=uid)
    await post(c,b,'join',status=404,code=code)
    await thread(c,b,gid,status=404)
    await post(c,a,'unban',gid,target=uid)
    assert (await post(c,b,'join',code=code))['role']=='member'
    await post(c,b,'leave',gid)
    await thread(c,b,gid,status=404)
    await post(c,a,'destroy',gid,confirm='Read')
    await thread(c,a,gid,status=404)


@pytest.mark.asyncio
async def test_chat_history_reply_search_votes_and_protected_download(journey):
    db,c = journey
    a = await create_actor(db,'Coach','teacher')
    b = await create_actor(db,'Learner','student')
    group = (await post(c,a,'create',title='Lab',topicMode=True))['id']
    empty = await thread(c,a,group)
    assert (await thread(c,a,group,'?rev='+empty['rev']))['unchanged']
    await post(c,b,'join',code=empty['code'])
    await post(c,a,'approve',group,target=str(b['id']))
    await post(c,b,'typing',group)
    assert (await thread(c,a,group))['typing']==['Learner']
    await post(c,a,'topic',group,topic='Grammar')
    key = str(uuid4())
    await asyncio.gather(*(post(c,b,'send',group,body='Test',topic='Grammar',clientId=key) for _ in range(2)))
    first = await thread(c,a,group,'?topic=Grammar')
    assert len(first['messages'])==1 and first['typing']==[]
    mid = first['messages'][0]['id']
    await post(c,b,'edit',group,message=mid,body='Noun')
    await post(c,a,'edit',group,403,message=mid,body='renamed')
    await post(c,b,'pin',group,403,message=mid)
    await post(c,a,'pin',group,message=mid)
    await post(c,a,'react',group,message=mid,emoji='🔥')
    await post(c,b,'save',group,message=mid)
    assert (await thread(c,a,group,'?filter=saved'))['messages']==[]
    assert (await thread(c,b,group,'?filter=saved&q=noun'))['messages'][0]['reactions']=={'🔥':1}
    await post(c,a,'send',group,reply=mid,body='Choose',options=['a','b'],answer=1,clientId=str(uuid4()))
    data = await thread(c,b,group)
    assert data['pin']['text']=='Noun'
    msg = data['messages'][-1]
    assert msg['reply']['text']=='Noun' and msg['poll']['answer'] is None
    await post(c,b,'vote',group,message=msg['id'],choice=0)
    await post(c,b,'vote',group,409,message=msg['id'],choice=1)
    assert (await thread(c,b,group))['messages'][-1]['poll']['answer']==1
    await post(c,a,'close',group,message=msg['id'])
    await post(c,a,'vote',group,400,message=msg['id'],choice=1)
    await post(c,b,'delete',group,message=mid)
    assert (await thread(c,a,group))['messages'][0]['reply'] is None
    payload = json.dumps(dict(action='send',id=group,clientId=str(uuid4())))
    await request(c,a,'POST',API,400,data={'data':payload},files={'file':('script.pdf',b'bad')})
    await request(c,a,'POST',API,data={'data':payload},files={'file':('Lesson.pdf',b'%PDF-1.7')})
    file = (await thread(c,b,group,'?filter=media'))['messages'][0]
    suffix = '/files/'+file['id']
    assert (await thread(c,b,group,suffix)).content==b'%PDF-1.7'
    assert (await request(c,b,'GET',API))['groups'][0]['unread']==2
    await post(c,b,'read',group,message=file['id'])
    assert not (await request(c,b,'GET',API))['groups'][0]['unread']
    await post(c,a,'remove',group,target=str(b['id']))
    await thread(c,b,group,suffix,404)


@pytest.mark.asyncio
async def test_group_invite_does_not_extend_class_access(journey):
    db,c = journey
    a = await create_actor(db,'Teacher','teacher')
    b = await create_actor(db,'Student','student')
    course = await db.fetchval("INSERT INTO courses(slug,title) VALUES('live-practice','Test') RETURNING id")
    cid = await db.fetchval("""INSERT INTO live_classes(course_id,teacher_user_id,title,scheduled_at,access_scope)
        VALUES($1,$2,'Class',now(),'assigned') RETURNING id""",course,a['id'])
    await post(c,b,'create',status=403,title='Not managed',classId=str(cid))
    gid = (await post(c,a,'create',title='Lessons',classId=str(cid)))['id']
    code = (await thread(c,a,gid))['code']
    await post(c,b,'join',status=404,code=code)
    await db.execute("INSERT INTO live_class_enrollments(live_class_id,user_id,assigned_by_user_id) VALUES($1,$2,$3)",cid,b['id'],a['id'])
    await post(c,b,'join',code=code)
    await post(c,a,'approve',gid,target=str(b['id']))
    assert (await thread(c,b,gid))['classId']==str(cid)
    await db.execute('DELETE FROM live_class_enrollments WHERE live_class_id=$1',cid)
    await thread(c,b,gid,status=404)
    assert not (await request(c,b,'GET',API))['groups']

@pytest.mark.asyncio
async def test_site_permissions_group_roles_and_public_directory(journey):
    db,c=journey
    teacher=await create_actor(db,'Teacher','teacher')
    student=await create_actor(db,'Learner','student')
    admin=await create_actor(db,'Administrator','admin')
    owner=await create_actor(db,'Site owner','owner')
    for account in (teacher,admin,owner):
        assert (await request(c,account,'GET',API))['canCreate']
        await post(c,account,'create',title='Private')
    assert not (await request(c,student,'GET',API))['canCreate']
    await post(c,student,'create',status=403,title='Not allowed',role='owner')
    assert not (await request(c,student,'GET',API+'?explore='))['groups']
    gid=(await post(c,teacher,'create',title='Debate',public=True,approval=False))['id']
    row=(await request(c,student,'GET',API+'?explore=deba'))['groups'][0]
    assert row['id']==gid and 'code' not in row
    await thread(c,admin,gid,status=404)
    await post(c,student,'join',publicId=gid)
    await post(c,admin,'join',publicId=gid)
    assert (await thread(c,admin,gid))['role']=='member'
    await post(c,admin,'promote',gid,403,target=str(student['id']))
    await post(c,teacher,'promote',gid,target=str(student['id']))
    assert (await thread(c,student,gid))['role']=='admin'
    assert await db.fetchval("SELECT role FROM users WHERE id=$1",student['id'])=='student'
    await post(c,student,'create',status=403,title='Still forbidden')
    await post(c,student,'topic',gid,403,topic='Debate')
    await post(c,teacher,'settings',gid,title='Debate',media=True,broadcast=False,slow=0,
               approval=False,public=False,topicMode=True)
    await post(c,owner,'join',status=404,publicId=gid)
    await post(c,student,'topic',gid,topic='Speaking')
    await post(c,student,'send',gid,clientId=str(uuid4()),body='Task',topic='Speaking')
    await post(c,teacher,'settings',gid,title='Debate',media=True,broadcast=False,slow=0,
               approval=False,public=False,topicMode=False)
    state=await thread(c,student,gid)
    assert not state['topics'] and state['messages'][0]['body']=='Task'
    await post(c,student,'send',gid,400,clientId=str(uuid4()),body='No',topic='Speaking')
    import base64
    image=base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=')
    data=dict(data=json.dumps(dict(action='photo',id=gid)))
    await request(c,admin,'POST',API,403,data=data,files={'file':('x.png',image)})
    await request(c,teacher,'POST',API,data=data,files={'file':('x.png',image)})
    assert (await thread(c,admin,gid,'/photo')).content==image
    await thread(c,owner,gid,'/photo',404)
    await post(c,teacher,'photo',gid,remove=True)
    await thread(c,admin,gid,'/photo',404)


@pytest.mark.asyncio
async def test_voice_permissions_and_relay(monkeypatch):
    from app import group_voice as voice

    class Socket:
        headers = {'origin':'https://school.test', 'host':'school.test'}

        def __init__(self,role,start=False):
            self.role=role
            self.uid=uuid4()
            self.query_params={'start':'1'} if start else {}
            self.incoming=asyncio.Queue()
            self.outgoing=asyncio.Queue()
            self.closed=None

        async def accept(self):
            pass

        async def close(self,code=1000):
            self.closed=code

        async def send_text(self,text):
            await self.outgoing.put(json.loads(text)['people'])

        async def send_bytes(self,data):
            await self.outgoing.put(data)

        async def receive(self):
            return {'type':'websocket.receive',**await self.incoming.get()}

        async def read(self):
            return await asyncio.wait_for(self.outgoing.get(),2)

    async def identity(ws,gid,member):
        return ws.uid, 'User', ws.role

    monkeypatch.setattr(voice,'authorize',identity)
    gid=uuid4()
    for start in (False,True):
        blocked=Socket('member',start)
        await voice.serve(blocked,gid,None)
        assert blocked.closed==4403 and gid not in voice.ROOMS
    manager=Socket('admin',True)
    learner=Socket('member')
    tasks=[asyncio.create_task(voice.serve(manager,gid,None))]
    try:
        assert (await manager.read())[0]['muted']
        tasks.append(asyncio.create_task(voice.serve(learner,gid,None)))
        assert len(await learner.read())==len(await manager.read())==2
        await learner.incoming.put({'text':'end'})
        await learner.incoming.put({'bytes':bytes(1280)})
        await learner.incoming.put({'text':'speak'})
        assert not (await manager.read())[1]['muted']
        await learner.incoming.put({'bytes':bytes(1280)})
        assert await manager.read()==bytes([1,0])+bytes(1280)
        voice.revoke(gid,manager.uid)
        await asyncio.wait_for(asyncio.gather(*tasks),2)
        assert gid not in voice.ROOMS and learner.closed==1000
    finally:
        voice.revoke(gid,None)
        await asyncio.gather(*tasks,return_exceptions=True)


@pytest.mark.asyncio
async def test_topics_keep_reads_replies_typing_search_and_pins_separate(journey):
    db,c=journey
    a=await create_actor(db,'Tutor','teacher')
    b=await create_actor(db,'Reader','student')
    gid=(await post(c,a,'create',title='Club',topicMode=True,approval=False,public=True))['id']
    await post(c,b,'join',publicId=gid)
    for topic in ['Grammar','Reading']:
        await post(c,a,'topic',gid,topic=topic)
    ids=[]
    for n,topic in enumerate(['Reading','','Grammar','Reading','']):
        await post(c,a,'send',gid,topic=topic,body=f'Task {n}',clientId=str(uuid4()))
        mid=(await thread(c,a,gid,'?topic='+topic))['messages'][-1]['id']
        ids.append(mid)
        await post(c,a,'pin',gid,message=mid)
    await post(c,a,'typing',gid,topic='Grammar')
    general=await thread(c,b,gid,'?topic=&q=Task')
    assert [m['body'] for m in general['messages']]==['Task 1','Task 4']
    assert [m['id'] for m in general['pins']]==[ids[1],ids[4]]
    assert general['typing']==[]
    grammar=await thread(c,b,gid,'?topic=Grammar&filter=pinned')
    assert [m['id'] for m in grammar['messages']]==[ids[2]]
    assert grammar['typing']==['Tutor']
    await post(c,b,'send',gid,400,topic='Reading',reply=ids[2],body='Cross',clientId=str(uuid4()))
    await post(c,b,'read',gid,message=ids[4],topic='Grammar')
    await post(c,b,'read',gid,message=ids[4],topic='')
    await post(c,b,'read',gid,message=ids[1],topic='')
    await post(c,b,'react',gid,message=ids[2],emoji='👍')
    await post(c,b,'save',gid,message=ids[2])
    assert (await request(c,b,'GET',API))['groups'][0]['unread']==3
    await post(c,b,'send',gid,topic='Reading',body='My answer',reply=ids[3],clientId=str(uuid4()))
    data=await thread(c,b,gid,'?topic=Reading')
    assert data['topicUnread']==[{'topic':'Grammar','count':1}]
    assert data['messages'][-1]['reply']['text']=='Task 3'
    assert [m['id'] for m in (await thread(c,b,gid,'?topic=Reading&before='+ids[3]))['messages']]==[ids[0]]
    assert (await request(c,b,'GET',API))['groups'][0]['unread']==1
    await post(c,b,'read',gid,topic='Grammar',message=ids[2])
    assert (await request(c,b,'GET',API))['groups'][0]['unread']==0
    saved=await thread(c,b,gid,'?topic=Grammar&filter=saved')
    assert saved['messages'][0]['mine']=='👍' and saved['topicUnread']==[]
    await post(c,a,'settings',gid,title='Club',media=True,broadcast=False,slow=0,approval=False,topicMode=False)
    ordinary=await thread(c,b,gid,'?topic=')
    assert len(ordinary['messages'])==6 and len(ordinary['pins'])==5
    await post(c,a,'settings',gid,title='Club',media=True,broadcast=False,slow=0,approval=False,topicMode=True)
    assert len((await thread(c,b,gid,'?topic=Reading'))['messages'])==3

