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
    a = await create_actor(db,'Group lead','student')
    b = await create_actor(db,'Classmate','student')
    uid = str(b['id'])
    assert (await c.get(API)).status_code==401
    gid = (await post(c,a,'create',title='Reading'))['id']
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
    group = (await post(c,a,'create',title='Lab'))['id']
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
