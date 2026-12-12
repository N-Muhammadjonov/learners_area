"""End-to-end classroom-to-Writing proof using an isolated native PostgreSQL database."""
from __future__ import annotations

import asyncio
import csv
import json
import os
from datetime import datetime, timedelta
from pathlib import Path
from urllib.parse import urlsplit
from uuid import uuid4
from zoneinfo import ZoneInfo

import asyncpg
import httpx
import pytest
import pytest_asyncio

from _finance_schema import DSN
from app import academy_payroll, academy_sessions, main
from app.academy_groups import today
from app.asgi import application
from app.db import initialize_connection
from app.security import SESSION_COOKIE, issue_token
from migrate_academy import upgrade

BACKEND = Path(__file__).resolve().parents[1]
ROOT = BACKEND.parents[1]
API = '/api/staff/academy'
BOT_API = '/api/internal/telegram/guardians'
BOT_SECRET = 'isolated-guardian-worker-test'
PLATFORM_MIGRATIONS = json.loads((BACKEND/'tests/platform-migrations.json').read_text())
ACADEMY_PLATFORM_MIGRATIONS = json.loads((BACKEND/'tests/academy-platform-migrations.json').read_text())


async def apply_platform_migrations(conn, files):
    for file in files:
        async with conn.transaction():
            await conn.execute((ROOT/file).read_text())


@pytest_asyncio.fixture
async def journey(monkeypatch, request):
    name = 'learners_journey_'+uuid4().hex
    liveness = urlsplit(DSN)
    assert liveness.hostname=='127.0.0.1' and liveness.path=='/coin_qa'
    try:
        admin = await asyncpg.connect(DSN)
    except OSError:
        if os.getenv('CI'):
            raise
        pytest.xfail('Disposable PostgreSQL at 127.0.0.1:55439 is unavailable')
    conn = pool = None
    created = False
    try:
        # Match the hosted roles in the dedicated localhost test cluster.
        for role in ('postgres', 'anon', 'authenticated', 'service_role'):
            if not await admin.fetchval('SELECT EXISTS(SELECT 1 FROM pg_roles WHERE rolname=$1)', role):
                await admin.execute(f'CREATE ROLE "{role}" NOLOGIN')
        await admin.execute(f'CREATE DATABASE "{name}"')
        created = True
        url = DSN.rsplit('/',1)[0]+'/'+name
        conn = await asyncpg.connect(url)
        await initialize_connection(conn)
        deferred = set(json.loads((BACKEND/'tests/migration-contract.json').read_text())['contentMigrations'])
        for file in sorted((BACKEND/'migrations').glob('*.sql')):
            if file.name not in deferred and file.name < getattr(request, 'param', '9999'):
                for sql in file.read_text().split('--> statement-breakpoint'):
                    statement = '\n'.join(line for line in sql.splitlines() if not line.lstrip().startswith('--'))
                    if statement.strip():
                        try:
                            await conn.execute(statement)
                        except Exception as exc:
                            raise RuntimeError(f'Fresh journey migration failed: {file.name}') from exc
        await apply_platform_migrations(conn, PLATFORM_MIGRATIONS)
        if getattr(request, 'param', None) is None:
            await apply_platform_migrations(conn, ACADEMY_PLATFORM_MIGRATIONS)
        pool = await asyncpg.create_pool(url, min_size=1,max_size=5,init=initialize_connection)
        async def get_pool():
            return pool
        monkeypatch.setattr(main,'pool',get_pool)
        monkeypatch.setenv('AUTH_SECRET','isolated-academy-journey-signing-key-2026')
        monkeypatch.setenv('RATE_LIMIT_BACKEND','memory')
        monkeypatch.setenv('RIWI_EVALUATION_MODE','independent-v1')
        monkeypatch.setenv('AI_EXTERNAL_ENABLED','false')
        monkeypatch.setenv('STT_PRIMARY_PROVIDER','none')
        monkeypatch.setenv('BOT_SERVICE_SECRET',BOT_SECRET)

        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=main.app),
                                     base_url='https://journey.test') as client:
            yield conn,client
    finally:
        if pool:
            await pool.close()
        if conn:
            await conn.close()
        if created:
            await admin.execute(f'DROP DATABASE "{name}"')
        await admin.close()


async def create_actor(conn, key, role, telegram=None):
    record = await conn.fetchrow(
        """INSERT INTO users(name,role,account_status,telegram_id)
           VALUES($1,$2,'active',$3) RETURNING *""",key,role,telegram)
    return dict(record)


async def request(client, actor, method, path, expected=200, **options):
    response=await client.request(method,path,headers={
        'origin':'https://journey.test','cookie':SESSION_COOKIE+'='+issue_token(actor)},**options)
    assert response.status_code==expected, (method,path,response.status_code,response.text)
    return response.json() if response.headers.get('content-type','').startswith('application/json') else response


async def bot_post(client, path, payload, expected=200):
    response=await client.post(BOT_API+path,headers={'Authorization':'Bearer '+BOT_SECRET},json=payload)
    assert response.status_code==expected,(path,response.status_code,response.text)
    return response.json()


@pytest.mark.asyncio
async def test_owner_role_status_and_removal_invalidate_only_the_selected_account(journey):
    conn, client = journey
    owner = await create_actor(conn, 'Access owner', 'owner')
    target = await create_actor(conn, 'Selected learner', 'student')
    other = await create_actor(conn, 'Other learner', 'student')
    events = asyncio.Queue()

    def received(_conn, _pid, _channel, payload):
        events.put_nowait(json.loads(payload))

    await conn.add_listener('la_access_changed', received)
    path = '/api/admin/users/' + str(target['id'])
    target_id = target['id']
    try:
        transaction = conn.transaction()
        await transaction.start()
        try:
            await conn.execute("UPDATE users SET role='teacher' WHERE id=$1", target_id)
        finally:
            await transaction.rollback()
        with pytest.raises(asyncio.TimeoutError):
            await asyncio.wait_for(events.get(), timeout=0.05)

        for method, suffix, body, expected_state in (
            ('PATCH', '/role', {'role': 'teacher'}, {'role': 'teacher'}),
            ('PATCH', '/role', {'role': 'student'}, {'role': 'student'}),
            ('POST', '/status', {'status': 'suspended'}, {'accountStatus': 'suspended'}),
            ('DELETE', '', None, None),
        ):
            options = {'json': body} if body else {}
            await request(client, owner, method, path + suffix, **options)
            assert await asyncio.wait_for(events.get(), timeout=5) == {'userId': str(target_id)}
            await request(client, target, 'GET', '/api/auth/state', 401)
            assert (await request(client, other, 'GET', '/api/auth/state'))['role'] == 'student'
            fresh = await conn.fetchrow('SELECT * FROM users WHERE id=$1', target_id)
            if expected_state is None:
                assert fresh is None
            else:
                target = dict(fresh)
                state = await request(client, target, 'GET', '/api/auth/state')
                assert expected_state.items() <= state.items()
        assert events.empty()
    finally:
        await conn.remove_listener('la_access_changed', received)


@pytest.mark.asyncio
async def test_mock_catalogue_staff_attempt_access_and_delete_preserve_existing_attempts(journey):
    conn, client = journey
    teacher = await create_actor(conn, 'Mock author', 'teacher')
    outsider = await create_actor(conn, 'Second teacher', 'teacher')
    learner = await create_actor(conn, 'Mock learner', 'student')
    course = await conn.fetchval("INSERT INTO courses(slug,title) VALUES('ielts','IELTS') RETURNING id")
    mock = await conn.fetchval("""INSERT INTO mock_tests(course_id,title,skill,publication_state,created_by_user_id)
        VALUES($1,'Test to remove','reading','published',$2) RETURNING id""", course, teacher['id'])
    attempt = await conn.fetchval("""INSERT INTO mock_attempts(user_id,mock_test_id,started_at)
        VALUES($1,$2,now()) RETURNING id""", learner['id'], mock)
    catalogue = '/api/mocks/catalog'
    staff = '/api/staff/mocks/' + str(mock)
    author_view = (await request(client, teacher, 'GET', catalogue))['tests'][0]
    assert author_view['canPreview'] is True and author_view['canStart'] is True
    outsider_view = (await request(client, outsider, 'GET', catalogue))['tests'][0]
    assert outsider_view['canStart'] is True and outsider_view['canPreview'] is False
    learner_view = (await request(client, learner, 'GET', catalogue))['tests'][0]
    assert learner_view['canStart'] is True and learner_view['canPreview'] is False
    await request(client, learner, 'DELETE', staff, 403)
    await request(client, outsider, 'DELETE', staff, 403)
    await request(client, teacher, 'DELETE', staff)
    await request(client, teacher, 'DELETE', staff)
    await request(client, teacher, 'GET', staff + '/preview', 404)
    await request(client, learner, 'POST', f'/api/mocks/{mock}/attempts', 404, json={})
    projection = await request(client, learner, 'GET', catalogue)
    assert projection['tests'] == [] and projection['attempts'][0]['id'] == str(attempt)
    assert await conn.fetchval('SELECT count(*) FROM audit_log WHERE action=$1', 'mock.deleted') == 1


@pytest.mark.asyncio
async def test_coin_and_vocabulary_rankings_include_owner_without_a_study_plan(journey):
    conn, client = journey
    owner = await create_actor(conn, 'Ranking owner', 'owner')
    learner = await create_actor(conn, 'Ranking learner', 'student')
    uid = owner['id']
    await conn.execute("""
        INSERT INTO coin_ledger(user_id,event_key,coins,module,activity_type)
        VALUES($1,'ranking-test',4,'reading','exam')
    """, uid)
    await conn.execute("""
        INSERT INTO vocab_point_events(user_id,kind,points,dedupe_key,ref_type,ref_id)
        VALUES($1,'game_answer',1,'vocab-ranking-test','user_vocabulary','ranking-test')
    """, uid)

    coins = '/api/study-plan/leaderboard'
    inactive = await create_actor(conn, 'Suspended learner', 'student')
    await conn.execute("UPDATE users SET account_status='suspended' WHERE id=$1", inactive['id'])
    await conn.execute("""
        INSERT INTO coin_ledger(user_id,event_key,coins,module,activity_type)
        VALUES($1,'old-ranking-test',3,'reading','exam')
    """, uid)
    await conn.execute("""
        UPDATE coin_ledger SET earned_at=now()-interval '40 days'
        WHERE user_id=$1 AND event_key='old-ranking-test'
    """, uid)

    # Ranking is automatic for active accounts; a study plan or opt-in is not required.
    ranked = (await request(client, owner, 'GET', coins))['standings']
    assert len(ranked) == 2
    assert [(row['alias'], row['rank'], row['coins'], row['mine']) for row in ranked] == [
        ('Ranking owner', 1, 4, True), ('Ranking learner', 2, 0, False)]
    for period, amount in [('month', 4), ('all', 7)]:
        rows = (await request(client, owner, 'GET', coins, params={'period': period}))['standings']
        assert len(rows) == 2 and rows[0]['coins'] == amount and rows[1]['coins'] == 0

    await request(client, owner, 'PUT', coins+'/participation', json={'enabled': True})
    assert (await request(client, owner, 'GET', coins))['standings'] == ranked
    assert not await conn.fetchval('SELECT EXISTS(SELECT 1 FROM study_plan_preferences WHERE user_id=$1)', uid)
    vocab = await request(client, owner, 'GET', '/api/vocabulary/leaderboard?view=standing')
    assert vocab['rank'] == 1 and vocab['points'] == 1 and vocab['top'][0]['isMe']

    await request(client, owner, 'PUT', coins+'/participation', json={'enabled': False})
    rows = (await request(client, learner, 'GET', coins))['standings']
    assert [(row['alias'], row['rank'], row['coins'], row['mine']) for row in rows] == [
        ('Ranking owner', 1, 4, False), ('Ranking learner', 2, 0, True)]



@pytest.mark.asyncio
async def test_sequence_speaking_topic_requires_all_questions_and_preserves_saved_progress(journey):
    from app.study_plan_speaking import (
        completed_speaking_topic, load_speaking_topics, repair_saved_speaking_topics,
    )
    from app.study_plan_rules import speaking_topic_source_key

    conn, client = journey
    owner = await create_actor(conn, 'Topic owner', 'owner')
    learner = await create_actor(conn, 'Topic learner', 'student')
    prompts = []
    for question, active in [('What do you study?', True), ('Why did you choose it?', True),
                             ('An inactive question', False)]:
        prompts.append(await conn.fetchval("""
            INSERT INTO speaking_prompts(part,category,topic,prompt_text,is_active,publication_state,available_in)
            VALUES('part1','part1','Regression topic',$1,$2,'published','["practice_alone"]')
            RETURNING id
        """, question, active))
    key = speaking_topic_source_key('part1', 'regression topic')
    pools = await load_speaking_topics(conn)
    material = next(item for item in pools['part1'] if item['source_key'] == key)
    assert material['title'] == 'Speaking — Regression topic'
    assert 'topic=regression+topic' in material['href'] and 'promptId' not in material['href']
    page = await request(client, learner, 'GET', '/api/speaking/practice/questions',
                         params={'part':'part1','topic':'regression topic','planTopic':'1'})
    assert {row['id'] for row in page['prompts']} == {str(p) for p in prompts[:2]}
    opened = await conn.fetchval("SELECT now()-interval '1 hour'")
    now = await conn.fetchval("SELECT now()")
    for actor in (owner, learner):
        uid = actor['id']
        cycle_id = await conn.fetchval("""
            INSERT INTO study_plan_30_cycles(user_id,started_on,timezone,cefr_level,current_day,opened_at)
            VALUES($1,current_date,'Asia/Tashkent','B2',2,$2) RETURNING id
        """, uid, opened)
        for day in (1, 2):
            await conn.execute("""
                INSERT INTO study_plan_30_tasks(cycle_id,day_number,slot,kind,title,href,source_key,minutes,completed_at)
                VALUES($1,$2,4,'speaking','Original question',$3,$4,20,$5)
            """, cycle_id, day, '/app/speaking/practice?promptId='+str(prompts[0]),
                'speaking:'+str(prompts[0]), opened if day == 1 else None)
        await repair_saved_speaking_topics(conn, {'id':cycle_id,'current_day':2})
        rows = await conn.fetch("""
            SELECT source_key,href,minutes,completed_at FROM study_plan_30_tasks
            WHERE cycle_id=$1 ORDER BY day_number
        """, cycle_id)
        assert rows[0]['source_key'] == 'speaking:'+str(prompts[0]) and rows[0]['completed_at'] == opened
        assert rows[1]['source_key'] == key and rows[1]['href'] == material['href']
        assert rows[1]['minutes'] == 20 and rows[1]['completed_at'] is None

        assert await completed_speaking_topic(conn, uid, key, opened, now, None) is None
        for prompt in [prompts[0], prompts[0], prompts[1]]:
            await conn.execute("""
                INSERT INTO speaking_attempts(user_id,prompt_id,part,status,recording_size,submitted_at)
                VALUES($1,$2,'part1','submitted',500,$3)
            """, uid, prompt, now)
            result = await completed_speaking_topic(conn, uid, key, opened, now, None)
            assert result == (now if prompt == prompts[1] else None)


@pytest.mark.asyncio
@pytest.mark.parametrize('journey', ['1115'], indirect=True)
async def test_managed_release_upgrades_a_live_baseline_atomically(journey, monkeypatch):
    conn, _ = journey
    monkeypatch.setenv('APP_ENV', 'production')
    monkeypatch.setenv('RATE_LIMIT_BACKEND', 'postgres')
    monkeypatch.setenv('PUBLIC_BASE_URL', 'https://journey.test')
    monkeypatch.delenv('ACADEMY_FEATURES_ENABLED', raising=False)
    owner = await create_actor(conn, 'Existing owner', 'owner')
    learner = await create_actor(conn, 'Existing learner', 'student')
    async with httpx.AsyncClient(transport=httpx.ASGITransport(app=application),
                                 base_url='https://journey.test') as client:
        assert (await request(client, learner, 'GET', '/api/auth/state'))['role'] == 'student'
        assert (await request(client, owner, 'GET', '/api/frontend/session'))['session']['academyEnabled'] is False
        for actor, path in (
            (owner, API+'/groups'), (owner, '/api/staff/finance/reconciliation'),
            (learner, '/api/finance/me'), (learner, '/api/academy/journey'),
            (learner, f"/api/guardian/children/{learner['id']}/attendance"),
        ):
            assert await request(client, actor, 'GET', path, 404) == {'detail':'Not Found'}
        pending = await upgrade(conn, apply=False)
        assert len(pending) == 17
        assert await conn.fetchval("SELECT to_regclass('la_academy_migrations.applied')") is None
        assert await conn.fetchval("SELECT to_regclass('public.finance_accounts')") is None
        # A prerequisite failure in the final file must roll back every earlier file.
        await conn.execute('ALTER TABLE reading_attempts RENAME COLUMN submitted_at TO previous_submitted_at')
        with pytest.raises(ValueError, match='1131.*rolled back'):
            await upgrade(conn, apply=True)
        assert await conn.fetchval("SELECT to_regclass('la_academy_migrations.applied')") is None
        assert await conn.fetchval("SELECT to_regclass('public.finance_accounts')") is None
        await conn.execute('ALTER TABLE reading_attempts RENAME COLUMN previous_submitted_at TO submitted_at')
        assert await upgrade(conn, apply=True) == pending
        await apply_platform_migrations(conn, ACADEMY_PLATFORM_MIGRATIONS)
        assert await upgrade(conn, apply=True) == []
        assert await upgrade(conn, apply=False) == []
        assert await conn.fetchval('SELECT count(*) FROM finance_accounts') == 12
        assert await conn.fetchval("SELECT name FROM users WHERE id=$1", learner['id']) == 'Existing learner'
        assert await conn.fetchval("SELECT to_regclass('public.reading_attempts_completed_user_submitted_idx')")
        await conn.execute("UPDATE la_academy_migrations.applied SET sha256='bad' WHERE name=$1", pending[0])
        with pytest.raises(ValueError, match='checksums differ'):
            await upgrade(conn, apply=False)
        monkeypatch.setenv('ACADEMY_FEATURES_ENABLED', '1')
        assert (await request(client, owner, 'GET', '/api/frontend/session'))['session']['academyEnabled'] is True
        assert (await request(client, owner, 'GET', API+'/groups'))['groups'] == []
        assert (await request(client, learner, 'GET', '/api/academy/journey'))['items'] == []
        assert (await request(client, owner, 'GET', '/api/staff/finance/reconciliation'))['journal']['balanced']


@pytest.mark.asyncio
async def test_classroom_writing_teacher_feedback_and_guardian_progress(journey, monkeypatch):
    conn,client=journey
    owner=await create_actor(conn,'Centre Owner','owner')
    admin=await create_actor(conn,'Finance Admin','admin')
    teacher=await create_actor(conn,'Assigned Teacher','teacher','800002')
    outsider=await create_actor(conn,'Unassigned Teacher','teacher')
    learner=await create_actor(conn,'Writing Learner','student')
    peer=await create_actor(conn,'Other Learner','student')
    parent=await create_actor(conn,'Writing Learner Parent','guardian','800001')
    course=await conn.fetchval("INSERT INTO courses(slug,title) VALUES('journey','Journey IELTS') RETURNING id")
    body={'id':str(uuid4()),'courseId':str(course),'teacherIds':[str(teacher['id'])],
          'name':'Journey IELTS','branch':'Tashkent','room':'101','capacity':4,
          'startsOn':str(today()-timedelta(days=3)),'status':'active'}
    group=await request(client,owner,'POST',API+'/groups',201,json=body)
    path=API+'/groups/'+group['id']
    lead_id = str(uuid4())
    lead_route = API+'/leads/'+lead_id
    fields = {'name':'Synthetic IELTS applicant', 'email':'applicant@example.test', 'source':'Website',
              'courseId':str(course), 'assignedTo':str(admin['id'])}
    created = await request(client,admin,'POST',API+'/leads',201,json={**fields,'id':lead_id})
    assert created['stage'] == 'new'
    trial_at = (datetime.now(ZoneInfo('Asia/Tashkent'))-timedelta(minutes=10)).isoformat()
    for revision, stage in enumerate(('contacted','trial_scheduled','trial_completed'), 1):
        await request(client, admin, 'PUT', lead_route, json={
            **fields, 'stage':stage, 'revision':revision,
            **({'trialAt':trial_at} if stage != 'contacted' else {}),
        })
    enrolled = await request(client,admin,'POST',lead_route+'/convert',json={
        'revision':4,'groupId':group['id'],'studentId':str(learner['id']),
    })
    assert enrolled['stage'] == 'enrolled' and enrolled['student_user_id'] == str(learner['id'])
    # This deliberate opt-in is the site's existing independent teaching authority.
    await request(client,owner,'POST','/api/admin/roster',303,
                  data={'action':'assign','teacherId':str(teacher['id']),'studentId':str(learner['id'])})
    today_date = today()
    lesson_day = today_date
    book = {'seriesId':str(uuid4()), 'room':'101', 'localDate':str(lesson_day),
            'localStart':'00:00', 'durationMinutes':15}
    lessons = await request(client,owner,'POST',path+'/sessions',201,json=book)
    lesson = path+'/sessions/'+lessons['sessions'][0]['id']

    class HeldLessonClock(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(lesson_day.year, lesson_day.month, lesson_day.day, 0, 16, tzinfo=tz)

    with monkeypatch.context() as clock:
        clock.setattr(academy_sessions,'datetime',HeldLessonClock)
        await request(client,owner,'PUT',lesson,json={'status':'held','revision':1})
    assigned_today=await request(client,teacher,'GET',API+'/today')
    assert assigned_today['classes']['count']==1
    assert assigned_today['classes']['items'][0]['href'].endswith('&view=sessions')
    assert (await request(client,outsider,'GET',API+'/today'))['classes']['count']==0
    await request(client,outsider,'GET',lesson+'/attendance',403)
    await request(client,teacher,'PUT',lesson+'/attendance',json={
        'id':str(uuid4()),'marks':[{'studentId':str(learner['id']),'revision':1,'status':'present'}]})

    finance = '/api/staff/finance'
    learner_id = str(learner['id'])
    period = today_date.strftime('%Y-%m')
    contract = (await request(client,admin,'POST',finance+'/contracts',json={
        'commandId':str(uuid4()),'studentUserId':learner_id,'courseId':str(course),
        'monthlyAmountMinor':800000,'startsOn':str(today_date),
    }))['contract']
    contract_path = finance+'/contracts/'+contract['id']
    await request(client,owner,'POST',contract_path+'/approve')
    await request(client,admin,'POST',contract_path+'/activate')
    await request(client,owner,'POST',contract_path+'/discounts',json={
        'commandId':str(uuid4()),'periodKey':period,'amountMinor':200000,'reason':'Approved pilot discount',
    })
    created_charge = (await request(client,admin,'POST',contract_path+'/installment',json={
        'commandId':str(uuid4()),'periodKey':period,'dueDate':str(today_date),
    }))['charge']
    charge_path = finance+'/charges/'+created_charge['id']
    await request(client,owner,'POST',charge_path+'/approve')
    await request(client,admin,'POST',charge_path+'/post',json={'commandId':str(uuid4())})
    receipt_body = {'studentUserId':learner_id,'amountMinor':250000,'method':'cash',
                    'idempotencyKey':str(uuid4())}
    receipt = await request(client,admin,'POST',finance+'/payments',json=receipt_body)
    repeated_receipt = await request(client,admin,'POST',finance+'/payments',json=receipt_body)
    assert receipt['payment']['id'] == repeated_receipt['payment']['id']
    assert await conn.fetchval('SELECT count(*) FROM tuition_payments WHERE student_user_id=$1',learner['id']) == 1
    summary = await request(client,owner,'GET',finance+'/summary')
    assert summary['outstandingReceivableMinor'] == 350000 and summary['collectedCashMinor'] == 250000
    await request(client,teacher,'GET',finance+'/summary',403)

    prompt=await conn.fetchval("""INSERT INTO writing_prompts(task_type,category,prompt,target_word_count,publication_state)
        VALUES('task2','Opinion','Should cities invest in public transportation?',250,'published') RETURNING id""")
    assigned=await request(client,teacher,'POST','/api/assignments',json={
        'title':'Public transport essay','targetUserId':str(learner['id']),'relatedWritingPromptId':str(prompt)})
    aid=assigned['assignment']['id']
    assert [x['id'] for x in (await request(client,learner,'GET','/api/assignments'))['assignments']]==[aid]
    assert (await request(client,peer,'GET','/api/assignments'))['assignments']==[]
    draft=await request(client,learner,'POST','/api/writing/submissions',json={'promptId':str(prompt)})
    sid=draft['id']
    essay=('Public transportation can make cities easier to live in. Reliable buses reduce traffic '
           'and help more people reach their jobs. For example, better weekend service is important '
           'for workers who cannot choose their hours. Cities should therefore improve public transport.')
    await request(client,peer,'PATCH','/api/writing/submissions/'+sid,404,json={'content':essay})
    await request(client,learner,'PATCH','/api/writing/submissions/'+sid,json={'content':essay})
    await request(client,learner,'POST','/api/writing/submissions/'+sid+'/submit')
    await request(client,learner,'POST','/api/assignments/'+aid+'/evaluate',json={})
    assert [row['status'] for row in (await request(client,teacher,'GET','/api/assignments'))['assignments'][0]['targets']]==['completed']
    assert await conn.fetchval('SELECT count(*) FROM evaluations WHERE source_id=$1',sid)==1
    first_completed = await conn.fetchval('SELECT completed_at FROM assignment_targets WHERE assignment_id=$1',aid)
    await request(client,learner,'POST','/api/assignments/'+aid+'/evaluate',json={})
    assert await conn.fetchval('SELECT completed_at FROM assignment_targets WHERE assignment_id=$1',aid)==first_completed

    feedback={'submissionId':sid,'overallBand':6.5,'comment':'Develop your second example.'}
    await request(client,teacher,'POST','/api/teacher/feedback',400,json={**feedback,'overallBand':6.3})
    await request(client,outsider,'POST','/api/teacher/feedback',404,json=feedback)
    for _ in range(2):
        await request(client,teacher,'POST','/api/teacher/feedback',json=feedback)
    assert await conn.fetchval("SELECT count(*) FROM writing_feedback WHERE submission_id=$1 AND source='teacher'",sid)==1
    for column in ('overall_band','task_response_band','coherence_band','lexical_band','grammar_band'):
        with pytest.raises(asyncpg.CheckViolationError):
            async with conn.transaction():
                await conn.execute(f'UPDATE writing_feedback SET {column}=6.3 WHERE submission_id=$1',sid)
    assert await conn.fetchval("""SELECT count(*) FROM notifications
        WHERE user_id=$1 AND type='TEACHER_FEEDBACK_RECEIVED'""",learner['id'])==1
    newer = await request(client,teacher,'POST','/api/assignments',json={
        'title':'A new essay on public transport','targetUserId':str(learner['id']),
        'relatedWritingPromptId':str(prompt)})
    newer_id = newer['assignment']['id']
    await request(client,learner,'POST','/api/assignments/'+newer_id+'/evaluate',409,json={})
    assert not await conn.fetchval('SELECT completed_at FROM assignment_targets WHERE assignment_id=$1',newer_id)
    await conn.execute("INSERT INTO onboarding_profiles(user_id,target_band,exam_date) VALUES($1,7.5,now())",
                       learner['id'])
    self_journey=await request(client,learner,'GET','/api/academy/journey',params={'studentId':str(peer['id'])})
    assert self_journey['goal']['targetBand']==7.5
    assert {item['kind'] for item in self_journey['items']}=={
        'group_joined','attendance','writing_submitted','teacher_feedback','assignment_completed'}
    assert all(item['href'].startswith('/app/') for item in self_journey['items'])
    staff_url=API+'/students/'+str(learner['id'])+'/journey'
    await request(client,outsider,'GET',staff_url,404)
    staff_journey=await request(client,teacher,'GET',staff_url)
    assert any(item.get('href','').endswith('#submission-'+sid) for item in staff_journey['items'])

    invitation=await request(client,learner,'POST','/api/guardians/invitations',201,json={'relationship':'mother'})
    profile=await conn.fetchval("""INSERT INTO guardian_profiles(telegram_user_id,user_id,channel_verified_at)
       VALUES($1,$2,now()) RETURNING id""",parent['telegram_id'],parent['id'])
    await conn.execute("""INSERT INTO telegram_contacts(telegram_user_id,chat_id,phone_verified_at)
       VALUES($1,$1,now())""",parent['telegram_id'])
    link=await conn.fetchval("""INSERT INTO guardian_links(guardian_profile_id,student_id,invitation_id,relationship,status)
       VALUES($1,$2,$3,'mother','awaiting_student') RETURNING id""",profile,learner['id'],invitation['invitationId'])
    child='/api/guardian/children/'+str(learner['id'])
    await request(client,parent,'GET',child+'/attendance',403)
    await request(client,parent,'GET',child+'/journey',403)
    await request(client,learner,'POST',f'/api/guardians/links/{link}/approve')
    assert (await request(client,parent,'GET',child+'/attendance'))['counts']['attended']==1
    progress=await request(client,parent,'GET',child+'/progress',params={'region':'progressSummary'})
    summary=progress['data']['progressSummary']
    assert summary['writing']['submissions']==1 and summary['assignments']['completed']==1
    assert essay not in json.dumps(progress) and feedback['comment'] not in json.dumps(progress)
    parent_journey=await request(client,parent,'GET',child+'/journey')
    assert parent_journey['goal'] is None
    assert all('href' not in item for item in parent_journey['items'])
    assert essay not in json.dumps(parent_journey) and feedback['comment'] not in json.dumps(parent_journey)
    await request(client,parent,'GET','/api/guardian/children/'+str(peer['id'])+'/journey',403)
    await request(client,parent,'GET','/api/guardian/children/'+str(peer['id'])+'/progress',403,
                  params={'region':'progressSummary'})
    await request(client,parent,'GET','/api/staff/finance/students/'+str(learner['id'])+'/statement',403)
    # A linked parent's real portal order continues the same admission/class/tuition
    # journey. Synthetic protocol credentials never contact a merchant.
    import base64
    for key,value in {'PAYME_ENVIRONMENT':'sandbox','PAYME_SANDBOX_VERIFIED':'1','PAYME_LIVE_VERIFIED':'0',
        'PAYME_MERCHANT_ID':'isolated-lifecycle','PAYME_KEY':'isolated-lifecycle-key','PAYME_LOGIN':'Paycom',
        'PAYMENTS_RETURN_ORIGIN':'https://journey.test'}.items():monkeypatch.setenv(key,value)
    order=await request(client,parent,'POST',child+'/payments/intents',json={
        'amountMinor':100000,'provider':'payme','idempotencyKey':str(uuid4())})
    provider_headers={'authorization':'Basic '+base64.b64encode(b'Paycom:isolated-lifecycle-key').decode()}
    prepared=await client.post('/api/payments/callbacks/payme',headers=provider_headers,json={
        'id':1,'method':'CreateTransaction','params':{'id':'lifecycle-parent-payment','time':int(datetime.now().timestamp()*1000),
        'amount':10000000,'account':{'order_id':order['intentId']}}})
    assert prepared.json()['result']['state']==1
    for _ in range(2):
        completed=await client.post('/api/payments/callbacks/payme',headers=provider_headers,json={
            'id':2,'method':'PerformTransaction','params':{'id':'lifecycle-parent-payment'}})
        assert completed.json()['result']['state']==2
    paid_account=await request(client,parent,'GET',child+'/payments')
    assert paid_account['position']['balanceDueMinor']==250000
    assert len(paid_account['history'])==2
    await conn.execute("INSERT INTO telegram_contacts(telegram_user_id,chat_id) VALUES($1,$1)",
                       teacher['telegram_id'])
    message={'body':'Your child completed the lesson.','linkIds':[str(link)],
             'idempotencyKey':str(uuid4()),'confirm':True}
    await request(client,outsider,'POST','/api/staff/guardian-messages/send',409,json=message)
    preview=await request(client,teacher,'POST','/api/staff/guardian-messages/preview',json=message)
    message['previewToken']=preview['previewToken']
    queued=await request(client,teacher,'POST','/api/staff/guardian-messages/send',201,json=message)
    assert (await request(client,teacher,'POST','/api/staff/guardian-messages/send',
                          json=message))['batchId']==queued['batchId']
    delivery=(await bot_post(client,'/deliveries/claim',{}))['deliveries'][0]
    assert delivery['chatId']==parent['telegram_id']
    await bot_post(client,'/deliveries/claim',{'results':[{'deliveryId':delivery['deliveryId'],
                   'status':'failed','retryAfterSeconds':1}]})
    await conn.execute("UPDATE guardian_message_deliveries SET next_attempt_at=now() WHERE id=$1",
                       delivery['deliveryId'])
    claimed=(await bot_post(client,'/deliveries/claim',{}))['deliveries']
    assert [item['deliveryId'] for item in claimed]==[delivery['deliveryId']]
    await bot_post(client,'/deliveries/claim',{'results':[{'deliveryId':delivery['deliveryId'],
                   'status':'sent','telegramMessageId':'9100'}]})
    answer={'actorTelegramId':parent['telegram_id'],'deliveryId':delivery['deliveryId'],
            'incomingMessageId':'9101','text':'Thank you for the update.'}
    assert (await bot_post(client,'/replies',answer))['duplicate'] is False
    assert (await bot_post(client,'/replies',answer))['duplicate'] is True
    reply=(await bot_post(client,'/replies/claim',{}))['replies']
    assert len(reply)==1 and reply[0]['chatId']==teacher['telegram_id']
    await request(client,learner,'POST',f'/api/guardians/links/{link}/revoke')
    await request(client,parent,'GET',child+'/progress',403,params={'region':'progressSummary'})
    await request(client,parent,'GET',child+'/journey',403)
    await bot_post(client,'/replies',{**answer,'incomingMessageId':'9102'},409)

    payroll = finance+'/payroll'
    payroll_period = lesson_day.strftime('%Y-%m')
    await request(client,owner,'POST',payroll+'/rules',json={
        'commandId':str(uuid4()),'teacherUserId':str(teacher['id']),
        'startsOn':str(lesson_day),'sessionMinor':100000,
    })
    parameters = {'teacherUserId':str(teacher['id']),'periodKey':payroll_period}
    estimate = await request(client,owner,'GET',payroll,params=parameters)
    assert estimate['estimate']['amountMinor'] == 100000
    finalization = {
        **parameters,'expectedAmountMinor':100000,'expectedCalculation':estimate['calculationHash'],
    }
    await request(client,owner,'POST',payroll+'/finalize',409,json=finalization)
    next_period = (lesson_day.replace(day=28)+timedelta(days=4)).replace(day=1)

    class ClosedPeriodClock(datetime):
        @classmethod
        def now(cls, tz=None):
            return datetime(next_period.year,next_period.month,1,12,tzinfo=tz)

    with monkeypatch.context() as clock:
        clock.setattr(academy_payroll,'datetime',ClosedPeriodClock)
        finalized = await request(client,owner,'POST',payroll+'/finalize',json=finalization)
    assert finalized['accruedMinor'] == 100000
    exported = await request(client,owner,'GET',finance+'/journal.csv',params={'period':period})
    assert exported.headers['content-type'].startswith('text/csv')
    lines = list(csv.DictReader(exported.text.splitlines()))
    assert sum(int(line['amount_minor']) for line in lines if line['direction']=='debit') == sum(
        int(line['amount_minor']) for line in lines if line['direction']=='credit'
    )
    assert any(line['source_id']==receipt['payment']['id'] for line in lines)
    checks = await request(client,owner,'GET',finance+'/reconciliation')
    assert checks['journal']['balanced'] and checks['summary']['ok']


@pytest.mark.asyncio
async def test_journey_projects_exact_practice_results_without_private_material(journey):
    conn,client=journey
    owner=await create_actor(conn,'Centre Owner','owner')
    learner=await create_actor(conn,'Practice Learner','student')
    peer=await create_actor(conn,'Practice Peer','student')
    passage=await conn.fetchval("""INSERT INTO reading_passages(title,body_text,publication_state)
       VALUES('Fixture passage','The evidence names a lighthouse.','published') RETURNING id""")
    reading_question=await conn.fetchval("""INSERT INTO reading_questions(passage_id,"order",type,type_code,
       question_text,correct_answer,explanation)
       VALUES($1,1,'short_answer','short_answer','Name the building.','lighthouse','Private reading key')
       RETURNING id""",passage)
    reading=await request(client,learner,'POST','/api/reading/attempts',json={'passageId':str(passage)})
    assert (await request(client,learner,'POST','/api/reading/attempts/'+reading['id']+'/submit',
                          json={'answers':[{'questionId':str(reading_question),'answer':'lighthouse'}]}))['score']==1
    listening=await conn.fetchval("""INSERT INTO listening_tests(created_by_user_id,title,audio_type,audio_url,publication_state)
       VALUES($1,'Fixture listening','audio','/api/resources/listening/fixture.mp3','published') RETURNING id""",owner['id'])
    listening_question=await conn.fetchval("""INSERT INTO listening_questions(test_id,"order",type,type_code,
       question_text,correct_answer,explanation)
       VALUES($1,1,'short_answer','short_answer','Write the place.','station','Private listening key')
       RETURNING id""",listening)
    attempt=await request(client,learner,'POST','/api/listening/attempts',json={'testId':str(listening)})
    from app.listening_draft import listening_draft_hash
    draft = {str(listening_question):'station'}
    await conn.execute('INSERT INTO listening_drafts(attempt_id,answers,audio_position) VALUES($1,$2::jsonb,10)',
                       attempt['id'],draft)
    submit_path = '/api/listening/attempts/'+attempt['id']+'/submit'
    answer_set = [{'questionId':str(listening_question),'answer':'station'}]
    conflict = await request(client,learner,'POST',submit_path,409,
                             json={'answers':answer_set,'expectedDraftHash':listening_draft_hash({},0)})
    assert conflict['error']=='draft_conflict'
    assert (await request(client,learner,'POST',submit_path,
                          json={'answers':answer_set,'expectedDraftHash':listening_draft_hash(draft,10)}))['score']==1
    speaking=await request(client,learner,'POST','/api/speaking/attempts',json={'part':'general'})
    sid=speaking['attempt']['id']
    # Exercise submission with an isolated storage reference and the configured no-STT path.
    await conn.execute("""UPDATE speaking_attempts SET recording_object_key='speaking/test-only.webm',
         recording_mime_type='audio/webm',recording_size=500 WHERE id=$1""",sid)
    result=await request(client,learner,'POST','/api/speaking/attempts/'+sid+'/submit',json={'durationMs':4000})
    assert result['recordingSaved'] is True and result['evaluated'] is False
    events=(await request(client,learner,'GET','/api/academy/journey'))['items']
    by_kind={item['kind']:item for item in events}
    assert set(by_kind)=={'reading_completed','listening_completed','speaking_submitted'}
    assert by_kind['reading_completed']['score']==by_kind['listening_completed']['score']==1
    assert all(value not in json.dumps(events) for value in
               ('lighthouse','Private reading key','Private listening key','test-only.webm'))
    assert (await request(client,peer,'GET','/api/academy/journey'))['items']==[]


@pytest.mark.asyncio
async def test_rescue_evidence_and_thresholds_respect_the_live_teacher_roster(journey):
    conn, client = journey
    owner = await create_actor(conn, 'Rescue Owner', 'owner')
    admin = await create_actor(conn, 'Rescue Admin', 'admin')
    teacher = await create_actor(conn, 'Rescue Teacher', 'teacher')
    outsider = await create_actor(conn, 'Rescue Outsider', 'teacher')
    guardian = await create_actor(conn, 'Rescue Guardian', 'guardian')
    learner = await create_actor(conn, 'Rescue Learner', 'student')
    peer = await create_actor(conn, 'Rescue Peer', 'student')
    course = await conn.fetchval("INSERT INTO courses(slug,title) VALUES('rescue','Rescue IELTS') RETURNING id")
    body = {'id':str(uuid4()),'courseId':str(course),'teacherIds':[str(teacher['id'])],
            'name':'Rescue IELTS','branch':'Tashkent','room':'101','capacity':4,
            'startsOn':str(today()-timedelta(days=10)),'status':'active'}
    group = await request(client, owner, 'POST', API+'/groups', 201, json=body)
    group_path = API+'/groups/'+group['id']
    for person in (learner, peer):
        await request(client, owner, 'POST', group_path+'/memberships', 201,
                      json={'studentId':str(person['id'])})
    await request(client, owner, 'POST', '/api/admin/roster', 303, data={
        'action':'assign','teacherId':str(teacher['id']),'studentId':str(learner['id']),
    })
    route = API+'/rescue'
    await request(client, guardian, 'GET', route, 403)
    await request(client, learner, 'GET', route, 403)
    await request(client, teacher, 'PUT', route+'/thresholds', 403, json={})
    await request(client, admin, 'PUT', route+'/thresholds', 403, json={})
    original = await request(client, owner, 'GET', route)
    assert {item['status'] for item in original['items']} == {'insufficient_data'}
    assert (await request(client, outsider, 'GET', route))['items'] == []
    settings = {**original['thresholds'], 'minimumMarkedSessions':2}
    saved = await request(client, owner, 'PUT', route+'/thresholds', json=settings)
    assert saved['revision'] == 2
    assert await request(client, owner, 'PUT', route+'/thresholds', json=settings) == saved
    await request(client, owner, 'PUT', route+'/thresholds', 409,
                  json={**settings,'minimumMarkedSessions':3})
    assert await conn.fetchval("SELECT count(*) FROM audit_log WHERE action='academy.rescue.thresholds_updated'") == 1

    await conn.execute("""UPDATE academy_group_memberships
                           SET starts_on=current_date-10,activated_on=current_date-10""")
    for offset, status in [(1,'absent'),(2,'absent'),(3,'excused'),(4,'not_marked')]:
        occurred = datetime.now(ZoneInfo('Asia/Tashkent'))-timedelta(days=offset)
        session = await conn.fetchval("""INSERT INTO academy_sessions(group_id,series_id,branch,room,starts_at,ends_at,status)
            VALUES($1,$2,'Tashkent','101',$3,$3::timestamptz+interval '1 hour','held') RETURNING id""",
            group['id'], uuid4(), occurred)
        await conn.execute("""INSERT INTO academy_attendance(session_id,membership_id,student_user_id,status,marked_at)
            SELECT $1,id,student_user_id,$2::varchar,CASE WHEN $2::varchar='not_marked' THEN NULL ELSE now() END
              FROM academy_group_memberships WHERE student_user_id=$3""", session, status, learner['id'])
    assigned=[]
    for offset in (1,2):
        task = await conn.fetchval("""INSERT INTO assignments(title,created_by_user_id,target_user_id,due_at)
            VALUES('Overdue evidence',$1,$2,now()-$3::int*interval '1 day') RETURNING id""",
            teacher['id'],learner['id'],offset)
        assigned.append(str(await conn.fetchval("""INSERT INTO assignment_targets(assignment_id,student_user_id,due_at)
            VALUES($1,$2,now()-$3::int*interval '1 day') RETURNING id""",task,learner['id'],offset)))
    reading = await conn.fetchval("""INSERT INTO reading_passages(title,body_text,publication_state)
        VALUES('Comparable passage','Synthetic text.','published') RETURNING id""")
    score_ids=[]
    for offset, score in [(3,30),(1,20)]:
        score_ids.append(str(await conn.fetchval("""INSERT INTO reading_attempts(
            user_id,passage_id,status,score,total_questions,submitted_at)
            VALUES($1,$2,'completed',$3,40,now()-$4::int*interval '1 day') RETURNING id""",
            learner['id'],reading,score,offset)))
    queue = await request(client, teacher, 'GET', route, params={'status':'needs_support'})
    assert len(queue['items'])==1
    item = queue['items'][0]
    assert (item['studentId'],item['groupId'],item['thresholdVersion']) == (str(learner['id']),group['id'],2)
    signals = {reason['ruleId']:reason for reason in item['reasons']}
    assert signals['attendance']['sampleSize']==2
    assert signals['attendance']['value']==0
    assert set(signals['overdue_assignments']['evidenceIds'])==set(assigned)
    assert signals['ielts_practice_drop']['value']==25
    assert signals['ielts_practice_drop']['evidenceIds']==score_ids
    assert item['priority']==3
    assert (await request(client, teacher, 'GET', route, params={'group_id':str(uuid4())}))['items']==[]
    assert (await request(client, owner, 'GET', route, params={'status':'insufficient_data'}))['items'][0]['studentId']==str(peer['id'])
    linked_second = await create_actor(conn,'Second assigned teacher','teacher')
    await conn.execute("INSERT INTO academy_group_teachers VALUES($1,$2)",group['id'],linked_second['id'])
    await request(client, owner, 'POST', '/api/admin/roster', 303, data={
        'action':'assign','teacherId':str(linked_second['id']),'studentId':str(learner['id']),
    })
    actions = route+'/'+group['id']+'/'+str(learner['id'])+'/actions'
    await request(client, outsider, 'GET', actions, 404)
    await request(client, teacher, 'GET', actions+'/assignees',403)
    choices = await request(client, owner, 'GET', actions+'/assignees')
    assert {entry['id'] for entry in choices['teachers']} == {str(teacher['id']),str(linked_second['id'])}
    await request(client, guardian, 'GET', actions, 403)
    await request(client, teacher, 'GET', route+'/'+group['id']+'/'+str(peer['id'])+'/actions', 404)

    def command(revision, action, **fields):
        return {'id':str(uuid4()),'revision':revision,'action':action,'reason':'Support check',**fields}

    first, second = command(0,'claim'), command(0,'claim')
    async def claim(actor, body):
        result = await client.post(actions,headers={'origin':'https://journey.test',
            'cookie':SESSION_COOKIE+'='+issue_token(actor)},json=body)
        return actor,body,result
    attempts = await asyncio.gather(claim(teacher,first),claim(linked_second,second))
    assert sorted(result.status_code for _,_,result in attempts)==[200,409]
    winner,won,claim_response = next(attempt for attempt in attempts if attempt[-1].status_code==200)
    loser = next(attempt[0] for attempt in attempts if attempt[-1].status_code==409)
    assert claim_response.json()['assignedTo']==str(winner['id'])
    assert await request(client,winner,'POST',actions,json=won)==claim_response.json()
    await request(client,winner,'POST',actions,409,json={**won,'reason':'Different payload'})
    await request(client,loser,'POST',actions,403,json=command(1,'note'))
    await request(client,winner,'POST',actions,json=command(1,'note'))
    await request(client,winner,'POST',actions,json=command(2,'plan',followUpOn=str(today()+timedelta(days=1))))
    await request(client,winner,'POST',actions,json=command(3,'follow_up'))
    await request(client,winner,'POST',actions,json=command(4,'resolve'))
    resolved = await request(client,owner,'GET',route,params={'workflow':'resolved'})
    assert len(resolved['items'])==1 and resolved['items'][0]['studentId']==item['studentId']
    await request(client,owner,'POST',actions,json=command(5,'reopen'))
    await request(client,owner,'POST',actions,409,json=command(6,'assign',assignee=str(outsider['id'])))
    await request(client,owner,'POST',actions,json=command(6,'assign',assignee=str(teacher['id'])))
    await request(client,teacher,'POST',actions,json=command(7,'dismiss'))
    history = await request(client,teacher,'GET',actions)
    assert [action['action'] for action in history['items']]==[
        'dismiss','assign','reopen','resolve','follow_up','plan','note','claim']
    assert all(action['createdAt'] and action['actorId'] and action['reason'] for action in history['items'])
    assert history['items'][5]['followUpOn']==str(today()+timedelta(days=1))
    assert await conn.fetchval("SELECT count(*) FROM academy_rescue_actions")==8
    await conn.execute('DELETE FROM teacher_student_links WHERE teacher_user_id=$1',teacher['id'])
    assert (await request(client, teacher, 'GET', route))['items']==[]
    admin_items = (await request(client, admin, 'GET', route, params={'status':'needs_support'}))['items']
    assert len(admin_items)==1 and admin_items[0]['studentId']==item['studentId']
    assert admin_items[0]['reasons']==item['reasons']

    await conn.execute("UPDATE users SET account_status='suspended' WHERE id=$1",learner['id'])
    await request(client,owner,'DELETE','/api/admin/users/'+str(learner['id']))
    assert await conn.fetchval("SELECT count(*) FROM academy_rescue_cases")==0
    assert await conn.fetchval("SELECT count(*) FROM academy_rescue_actions")==0
    assert await conn.fetchval("SELECT count(*) FROM audit_log WHERE action='account.deleted'")==1

    # A learner with real journal history remains protected.
    transaction = uuid4()
    async with conn.transaction():
        statement = await conn.fetchval("""INSERT INTO finance_journal_entries(
            transaction_id, source_type, source_id, student_user_id)
            VALUES($1,'fixture',$2,$3) RETURNING id""",transaction,uuid4(),peer['id'])
        await conn.execute("""INSERT INTO finance_journal_lines(
            transaction_id,entry_id,account_id,direction,amount_minor)
            SELECT $1,$2,id,CASE WHEN code='cash_on_hand' THEN 'debit' ELSE 'credit' END,100
            FROM finance_accounts WHERE code IN ('cash_on_hand','accounts_receivable')""",transaction,statement)
    with pytest.raises(asyncpg.ObjectNotInPrerequisiteStateError,match='finance_journal_is_append_only'):
        await conn.execute('UPDATE finance_journal_entries SET memo=$2 WHERE id=$1',statement,'Changed')
    with pytest.raises(asyncpg.ObjectNotInPrerequisiteStateError,match='finance_journal_is_append_only'):
        await conn.execute('DELETE FROM users WHERE id=$1',peer['id'])
    assert await conn.fetchval('SELECT student_user_id FROM finance_journal_entries WHERE id=$1',statement)==peer['id']


@pytest.mark.asyncio
async def test_coin_daily_claim_with_migrated_user_roles(journey):
    conn, client = journey
    owner = await create_actor(conn, 'Coin Owner', 'owner')
    guardian = await create_actor(conn, 'Coin Guardian', 'guardian')
    endpoint = '/api/coins/daily/claim'
    await request(client, guardian, 'POST', endpoint, 403)
    first = await request(client, owner, 'POST', endpoint)
    retry = await request(client, owner, 'POST', endpoint)
    assert first['awarded'] == 1 and retry['awarded'] == 0
    assert await conn.fetchval('SELECT count(*) FROM coin_ledger WHERE user_id=$1', owner['id']) == 1


@pytest.mark.asyncio
async def test_fair_score_keeps_published_mock_and_excludes_pending_or_ungraded_runs(journey):
    from app.fair_scores import averages

    conn, _ = journey
    learner = await create_actor(conn, 'Fair Score learner', 'student')
    course = await conn.fetchval("INSERT INTO courses(slug,title) VALUES('fair-mock','IELTS') RETURNING id")
    test = await conn.fetchval("""INSERT INTO mock_tests(course_id,title,skill,publication_state)
        VALUES($1,'Fair Score Mock','reading','published') RETURNING id""", course)
    attempt = await conn.fetchval("""INSERT INTO mock_attempts(user_id,mock_test_id,status,started_at,finished_at,estimated_band)
        VALUES($1,$2,'submitted',now()-interval '8 days',now()-interval '8 days',6.5) RETURNING id""", learner['id'], test)
    await conn.execute("""INSERT INTO mock_attempts(user_id,mock_test_id,status,started_at,finished_at,estimated_band)
        VALUES($1,$2,'awaiting_grading',now()-interval '10 days',now()-interval '10 days',8),
              ($1,$2,'completed',now()-interval '9 days',now()-interval '9 days',NULL),
              ($1,$2,'published',now()-interval '2 days',now()-interval '2 days',7.5)""", learner['id'], test)
    expected = {'band':6.5,'accuracy':None,'eligible':1,'scored':2}
    assert (await averages(conn, learner['id']))['mocks'] == expected
    await conn.execute("UPDATE mock_attempts SET status='published' WHERE id=$1", attempt)
    assert (await averages(conn, learner['id']))['mocks'] == expected


@pytest.mark.asyncio
async def test_lesson_progress_requires_enrollment_and_completed_content_stays_readable(journey):
    conn, client = journey
    learner = await create_actor(conn, 'Course learner', 'student')
    course = await conn.fetchval("INSERT INTO courses(slug,title) VALUES('lesson-scope','IELTS') RETURNING id")
    module = await conn.fetchval('''INSERT INTO course_modules(course_id,slug,title,"order")
        VALUES($1,'module','Module',1) RETURNING id''', course)
    unit = await conn.fetchval('''INSERT INTO units(module_id,slug,title,"order")
        VALUES($1,'unit','Unit',1) RETURNING id''', module)
    lesson = await conn.fetchval('''INSERT INTO lessons(unit_id,slug,title,"order",publication_state,default_state)
        VALUES($1,'lesson','Lesson',1,'published','available') RETURNING id''', unit)
    endpoint = f'/api/lessons/{lesson}'
    await request(client, learner, 'GET', endpoint, 404)
    await request(client, learner, 'POST', endpoint+'/state', 404, json={'state':'in_progress'})
    await conn.execute('INSERT INTO enrollments(user_id,course_id) VALUES($1,$2)', learner['id'], course)
    await request(client, learner, 'POST', endpoint+'/state', json={'state':'in_progress'})
    await request(client, learner, 'POST', endpoint+'/state', json={'state':'completed'})
    first = (await request(client, learner, 'GET', endpoint))['progress']
    assert first['state'] == 'completed' and first['completedAt']
    await request(client, learner, 'POST', endpoint+'/state', 409, json={'state':'in_progress'})
    assert (await request(client, learner, 'GET', endpoint))['progress'] == first


@pytest.mark.asyncio
async def test_reading_editorial_edition_applies_to_new_attempt_without_regrading_legacy(journey):
    from app.reading_editorial import SCORING_POLICY

    conn, client = journey
    learner = await create_actor(conn, 'New Reading learner', 'student')
    historical = await create_actor(conn, 'Legacy Reading learner', 'student')
    passage = await conn.fetchval("""INSERT INTO reading_passages(title,body_text,publication_state)
        VALUES('The pesticide-free village',
        'Residents said they gathered seeds from the surrounding area to sell for NPM in other villages.',
        'published') RETURNING id""")
    question = '19941ac4-92b2-5db6-81a8-db50bd7cfdab'
    await conn.execute('''INSERT INTO reading_questions(id,passage_id,"order",type,type_code,question_text,
        correct_answer,accepted_answers,explanation)
        VALUES($1,$2,12,'short_answer','sentence_completion','What did the women collect?',
        'neem cakes','["cakes"]'::jsonb,'Historical authored explanation')''', question, passage)
    legacy = await conn.fetchval('INSERT INTO reading_attempts(user_id,passage_id) VALUES($1,$2) RETURNING id',
                                 historical['id'], passage)
    new = await request(client,learner,'POST','/api/reading/attempts',json={'passageId':str(passage)})
    assert await conn.fetchval('SELECT score_policy_version FROM reading_attempts WHERE id=$1',new['id'])==SCORING_POLICY
    corrected = await request(client,learner,'POST','/api/reading/attempts/'+new['id']+'/submit',
                              json={'answers':[{'questionId':question,'answer':'seeds'}]})
    assert corrected['score']==1
    unchanged = await request(client,historical,'POST',f'/api/reading/attempts/{legacy}/submit',
                              json={'answers':[{'questionId':question,'answer':'cakes'}]})
    assert unchanged['score']==1
    assert await conn.fetchval('SELECT correct_answer FROM reading_questions WHERE id=$1',question)=='neem cakes'


@pytest.mark.asyncio
async def test_article_progress_and_reward_roll_back_together(journey, monkeypatch):
    from app import article_progress_port, coin_rewards
    from unittest.mock import AsyncMock

    conn, client = journey
    learner = await create_actor(conn, 'Article learner', 'student')
    monkeypatch.setattr(article_progress_port,'article_ids',lambda: {'test-article'})
    monkeypatch.setattr(article_progress_port,'article_answer_key',lambda _: (('tree',),('forest',)))
    monkeypatch.setattr(coin_rewards,'article_question_count',lambda _: 2)
    endpoint = '/api/reading/articles/test-article/complete'
    completion_id = str(uuid4())
    answers = {'answers':['tree','wrong'], 'completionId':completion_id}
    async def counts():
        return await conn.fetchval("""SELECT count(*) FROM activity_events WHERE user_id=$1
            AND type IN ('READING_ARTICLE_COMPLETIONS','READING_ARTICLE_PLAN_COMPLETED')""",learner['id'])
    with monkeypatch.context() as failed:
        failed.setattr(coin_rewards,'award_answers',AsyncMock(side_effect=asyncpg.PostgresError('synthetic write failure')))
        await request(client,learner,'POST',endpoint,503,json=answers)
    assert await counts() == 0
    result = await request(client,learner,'POST',endpoint,json=answers)
    assert (result['score'],result['total']) == (1,2)
    assert await counts() == 2
    assert await conn.fetchval("""SELECT (payload->>'score')::int FROM activity_events WHERE user_id=$1
        AND type='READING_ARTICLE_PLAN_COMPLETED'""",learner['id']) == 1
    retries = await asyncio.gather(*[request(client,learner,'POST',endpoint,json=answers) for _ in range(2)])
    assert [retry['score'] for retry in retries] == [1, 1]
    await request(client,learner,'POST',endpoint,409,
                  json={'answers':['tree','forest'], 'completionId':completion_id})
    assert await counts() == 2


@pytest.mark.asyncio
async def test_saved_plan_writing_repair_leaves_the_owner_and_completed_work_intact(journey):
    from app.study_plan_thirty_port import _repair_saved_plan_practice, _repair_writing_grammar

    conn, _client = journey
    student = await create_actor(conn, 'Saved plan student', 'student')
    owner = await create_actor(conn, 'Saved plan owner', 'owner')
    original = 'writing:' + str(uuid4())
    for user in (student, owner):
        cycle = await conn.fetchrow("""INSERT INTO study_plan_30_cycles
            (user_id,started_on,timezone,cefr_level,duration_days)
            VALUES($1,current_date,'Asia/Tashkent','B2',30) RETURNING *""", user['id'])
        await conn.execute("""INSERT INTO study_plan_30_tasks
            (cycle_id,day_number,slot,kind,title,href,source_key,minutes,completed_at)
            VALUES($1,4,3,'writing','Pending prompt','/app/writing', $2,25,NULL),
                  ($1,7,3,'writing','Completed prompt','/app/writing', $2,25,NOW()),
                  ($1,8,3,'writing','Pending course','/app/grammar?tab=writing&book=wr-083',
                   'skill-grammar:writing:task2:wr-083:0',25,NULL)""", cycle['id'], original)
        writing_grammar = 'skill-grammar:writing:task2:wr-083:0'
        await conn.execute("""INSERT INTO study_plan_30_tasks
            (cycle_id,day_number,slot,kind,title,href,source_key,minutes,stage_index,block_weights)
            VALUES($1,4,0,'grammar','Pending grammar','/app/grammar?tab=writing&book=wr-083',$2,25,0,'[1,1,1]'::jsonb)""",
            cycle['id'], writing_grammar)

        is_owner = user['role'] == 'owner'
        await _repair_saved_plan_practice(conn, cycle, owner=is_owner)
        await _repair_saved_plan_practice(conn, cycle, owner=is_owner)
        pending, completed, wrong_course = await conn.fetch("""SELECT source_key,minutes,completed_at
            FROM study_plan_30_tasks WHERE cycle_id=$1 AND kind='writing' ORDER BY day_number""", cycle['id'])
        assert pending['minutes'] == completed['minutes'] == 25
        assert pending['completed_at'] is None
        assert completed['completed_at'] is not None
        assert completed['source_key'] == original
        if is_owner:
            assert pending['source_key'] == original
            assert wrong_course['source_key'] == 'typing:300'
        else:
            assert pending['source_key'].startswith('skill-grammar:writing:academic:')
            assert wrong_course['source_key'].startswith('skill-grammar:writing:academic:')
        await _repair_writing_grammar(conn, cycle, owner=is_owner)
        grammar = await conn.fetchval("SELECT source_key FROM study_plan_30_tasks WHERE cycle_id=$1 AND kind='grammar'",
                                      cycle['id'])
        assert grammar.startswith('grammar-book:v62:') if is_owner else grammar == writing_grammar


@pytest.mark.asyncio
async def test_guardian_revocation_serializes_with_progress_and_separates_children(journey, monkeypatch):
    from app import browser_activity, guardian_port
    conn, client = journey
    parent = await create_actor(conn, 'Two children', 'guardian', '810000')
    profile = await conn.fetchval("""INSERT INTO guardian_profiles(telegram_user_id,user_id,channel_verified_at)
        VALUES($1,$2,now()) RETURNING id""", parent['telegram_id'], parent['id'])
    await conn.execute("""INSERT INTO telegram_contacts(telegram_user_id,chat_id,phone_verified_at)
        VALUES($1,$1,now())""", parent['telegram_id'])
    children = []
    for number in (1, 2):
        student = await create_actor(conn, f'Child {number}', 'student')
        invitation = await request(client, student, 'POST', '/api/guardians/invitations', 201,
                                   json={'relationship':'mother'})
        link = await conn.fetchval("""INSERT INTO guardian_links
            (guardian_profile_id,student_id,invitation_id,relationship,status)
            VALUES($1,$2,$3,'mother','awaiting_student') RETURNING id""",
            profile, student['id'], invitation['invitationId'])
        await request(client, student, 'POST', f'/api/guardians/links/{link}/approve')
        children.append((student, link, '/api/guardian/children/'+str(student['id'])))

    student, link, path = children[0]
    params = {'region':'progressSummary'}
    entered, release = asyncio.Event(), asyncio.Event()
    real = browser_activity.progress_region

    async def paused(con, uid, region):
        if uid == student['id']:
            assert con.is_in_transaction()
            entered.set()
            await asyncio.wait_for(release.wait(), 5)
        return await real(con, uid, region)

    monkeypatch.setattr(browser_activity, 'progress_region', paused)
    reader = asyncio.create_task(request(client, parent, 'GET', path+'/progress', params=params))
    await asyncio.wait_for(entered.wait(), 5)
    try:
        # The read must still own its link until the protected queries finish.
        with pytest.raises(asyncpg.LockNotAvailableError):
            await conn.fetchrow('SELECT id FROM guardian_links WHERE id=$1 FOR UPDATE NOWAIT', link)
        revoke = asyncio.create_task(request(client, student, 'POST', f'/api/guardians/links/{link}/revoke'))
        other = await request(client, parent, 'GET', children[1][2]+'/progress', params=params)
        assert other['child']['studentId'] == str(children[1][0]['id'])
        assert not revoke.done()
    finally:
        release.set()
    assert (await reader)['child']['studentId'] == str(student['id'])
    await revoke
    for region in guardian_port.PROGRESS_REGIONS:
        await request(client, parent, 'GET', path+'/progress', 403, params={'region':region})
    await request(client, parent, 'GET', path+'/leaderboard', 403)

    # Revocation wins the second race, even if the request began before COMMIT.
    student, link, path = children[1]
    attempt = asyncio.Event()
    original_child = guardian_port.child_user

    async def observed(*args, **kwargs):
        attempt.set()
        return await original_child(*args, **kwargs)

    monkeypatch.setattr(guardian_port, 'child_user', observed)
    async with conn.transaction():
        _, _, status = await guardian_port.decide_link(conn, student['id'], str(link), 'revoke')
        assert status == 200
        reader = asyncio.create_task(request(client, parent, 'GET', path+'/progress', 403, params=params))
        await asyncio.wait_for(attempt.wait(), 5)
    await reader
