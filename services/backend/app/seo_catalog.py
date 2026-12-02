"""Indexable, metadata-only catalogue. The existing authenticated app owns all material access."""
from __future__ import annotations

import asyncio
from dataclasses import dataclass
from hashlib import sha256
from html import escape
import re
import unicodedata
from urllib.parse import urlencode
from xml.sax.saxutils import escape as xml_escape

CATEGORIES = {
    'reading': ('IELTS Reading Answers', 'Reading passages and practice'),
    'academic-reading': ('IELTS Academic Reading', 'Academic reading practice tests'),
    'reading-articles': ('English Reading Articles', 'Reading and vocabulary practice'),
    'listening': ('IELTS Listening', 'Listening tests and practice'),
    'writing': ('IELTS Writing', 'Task 1, Task 2 and writing lessons'),
    'speaking': ('IELTS Speaking', 'Speaking topics and lessons'),
    'grammar': ('English Grammar', 'Grammar topics and practice'),
    'vocabulary': ('IELTS Vocabulary', 'Vocabulary topic packs'),
    'mock-tests': ('IELTS Mock Tests', 'Published mock tests'),
}
MAX_ENTRIES = 45000


def is_public_catalog_path(path):
    if path in ('/ielts', '/ielts/sitemap.xml'):
        return True
    parts = path.split('/')
    return (len(parts) in (3, 4) and parts[:2] == ['', 'ielts']
            and parts[2] in CATEGORIES
            and (len(parts) == 3 or re.fullmatch(r'[a-z0-9][a-z0-9-]{0,159}', parts[3]) is not None))


@dataclass(frozen=True)
class Entry:
    category: str
    key: str
    title: str
    destination: str

    @property
    def path(self):
        ascii_title = unicodedata.normalize('NFKD', self.title).encode('ascii', 'ignore').decode()
        slug = re.sub(r'[^a-z0-9]+', '-', ascii_title.lower()).strip('-')[:100].rstrip('-') or 'material'
        suffix = sha256(self.key.encode('utf-8')).hexdigest()[:16]
        return f'/ielts/{self.category}/{slug}-{suffix}'


def entry(category, key, title, destination):
    title = ' '.join(str(title or '').split())
    if not title or len(title) > 250 or not destination.startswith('/app/'):
        return None
    return Entry(category, str(key), title, destination)


def _live(alias):
    return f"({alias}.publication_state='published' OR ({alias}.publication_state='scheduled' AND {alias}.publish_at<=NOW()))"


def _not_deleted(alias):
    return f"""NOT EXISTS (SELECT 1 FROM activity_events d
        WHERE d.id=md5('deleted-content:'||{alias}.id::text)::uuid AND d.type='CONTENT_DELETED')"""


def article_entries(articles):
    return [item for row in articles
            if isinstance(row, dict) and re.fullmatch(r'[a-z0-9-]+', str(row.get('id', '')))
            if (item := entry('reading-articles', row['id'], row.get('title'),
                             '/app/reading/articles/'+row['id']))]


async def _query(con, sql):
    rows = await con.fetch(sql + f' LIMIT {MAX_ENTRIES+1}')
    if len(rows) > MAX_ENTRIES:
        raise ValueError('seo_catalogue_limit')
    return rows


async def load_catalog(category=None, *, articles=()):
    """Read only published catalogue metadata, never passage bodies, questions, keys,
    personal data, drafts, staff materials or learner attempts. No session impersonation.
    """
    from . import main as core
    from .browser_reading import academic_question_count
    from .browser_listening import PRODUCT_SQL, NOT_DELETED
    from .vocabulary_packs_port import available_topic_packs

    result = []

    def add(cat, key, title, destination):
        item = entry(cat, key, title, destination)
        if item:
            result.append(item)

    def wants(cat):
        return category is None or category == cat

    if wants('reading-articles'):
        result.extend(article_entries(articles))
    if category == 'reading-articles':
        return result

    async with asyncio.timeout(12):
        db = await core.pool()
        async with db.acquire() as con:
            if wants('reading'):
                # The same set and passage links used by the General Reading library.
                rows = await _query(con, f"""SELECT DISTINCT ON (p.id)
                    p.id::text AS key,p.title,g.set_id::text AS set_id,g.passage_no
                    FROM general_reading_passages g
                    JOIN general_reading_sets s ON s.id=g.set_id
                    JOIN reading_passages p ON p.id=g.passage_id
                    WHERE {_live('p')} AND {_live('s')}
                    AND {_not_deleted('p')} AND {_not_deleted('s')}
                    AND EXISTS (SELECT 1 FROM reading_questions q WHERE q.passage_id=p.id)
                    ORDER BY p.id,s.created_at,g.set_id,g.passage_no""")
                for r in rows:
                    add('reading', r['key'], r['title'],
                        f"/app/reading/general/{r['set_id']}?passage={r['passage_no']}")

            if wants('academic-reading'):
                rows = await _query(con, f"""SELECT s.id::text AS key,s.title
                    FROM general_reading_sets s
                    WHERE {_live('s')} AND {_not_deleted('s')}
                    AND (SELECT count(*) FROM general_reading_passages g WHERE g.set_id=s.id)=3
                    AND NOT EXISTS (SELECT 1 FROM general_reading_passages g
                        JOIN reading_passages p ON p.id=g.passage_id WHERE g.set_id=s.id
                        AND (g.passage_no NOT IN (1,2,3) OR NOT {_live('p')}
                        OR NOT {_not_deleted('p')}
                        OR NOT EXISTS(SELECT 1 FROM reading_questions q WHERE q.passage_id=p.id)))
                    AND {academic_question_count()}
                    ORDER BY s.title,s.id""")
                for r in rows:
                    add('academic-reading', r['key'], r['title'], '/app/reading/academic/'+r['key'])

            if wants('listening'):
                rows = await _query(con, f"""SELECT t.id::text AS key,t.title,{PRODUCT_SQL} AS product
                    FROM listening_tests t LEFT JOIN listening_packages p ON p.test_id=t.id
                    WHERE {_live('t')} AND {NOT_DELETED}
                    ORDER BY t.title,t.id""")
                for r in rows:
                    route = {'general_section':'general', 'academic_full_test':'academic'}.get(r['product'], 'tests')
                    add('listening', r['key'], r['title'], f"/app/listening/{route}/{r['key']}")

            if wants('writing'):
                for table, route, kind in (
                    ('writing_lessons', '/app/writing/lessons/', 'lesson'),
                    ('writing_translation_sets', '/app/writing/translation/', 'translation'),
                ):
                    rows = await _query(con, f"""SELECT t.id::text AS key,t.title FROM {table} t
                        WHERE {_live('t')} AND {_not_deleted('t')} ORDER BY t.title,t.id""")
                    for r in rows:
                        add('writing', kind+':'+r['key'], r['title'], route+r['key'])

                rows = await _query(con, f"""SELECT t.id::text AS key,t.title FROM writing_model_texts t
                    WHERE {_live('t')} AND {_not_deleted('t')}
                    AND EXISTS (SELECT 1 FROM writing_language_patterns p
                        WHERE p.source_ref=t.id::text AND {_live('p')})
                    ORDER BY t.title,t.id""")
                for r in rows:
                    add('writing', 'model:'+r['key'], r['title'],
                        '/app/writing?'+urlencode({'tab':'language-stealing','source':r['key']}))

                # Prompt text itself is private. Index task/category labels, not questions.
                rows = await _query(con, f"""SELECT DISTINCT p.task_type::text AS task,
                    p.category::text AS category FROM writing_prompts p
                    WHERE p.is_active AND {_live('p')} AND {_not_deleted('p')}
                    AND p.task_type IN ('task1','task2') ORDER BY task,category""")
                for r in rows:
                    task = 'Task 1' if r['task']=='task1' else 'Task 2'
                    label = str(r['category'] or 'Practice').replace('_',' ').replace('-',' ').title()
                    add('writing', 'task:'+r['task']+':'+label, task+' – '+label, '/app/writing?tab=exam')

            if wants('speaking'):
                rows = await _query(con, f"""SELECT p.part::text AS part,lower(btrim(p.topic)) AS topic,
                    min(btrim(p.topic)) AS title FROM speaking_prompts p
                    WHERE {_live('p')} AND {_not_deleted('p')}
                    AND p.part IN ('part1','part2','part3','general') AND btrim(p.topic)<>''
                    AND (p.available_in @> '["practice_alone"]'::jsonb
                         OR p.available_in @> '["live_partner"]'::jsonb)
                    GROUP BY p.part,lower(btrim(p.topic)) ORDER BY part,topic""")
                for r in rows:
                    part = {'part1':'Part 1','part2':'Part 2','part3':'Part 3','general':'General'}[r['part']]
                    add('speaking', 'topic:'+r['part']+':'+r['topic'], r['title']+' – '+part,
                        '/app/speaking/practice?'+urlencode({'part':r['part'],'topic':r['topic']}))

                rows = await _query(con, f"""SELECT m.id::text AS key,m.title FROM speaking_materials m
                    WHERE {_live('m')} AND {_not_deleted('m')}
                    AND m.category IN ('part1','part2','part3','general','top_structures')
                    ORDER BY m.title,m.id""")
                for r in rows:
                    add('speaking', 'material:'+r['key'], r['title'],
                        '/app/speaking/lessons?'+urlencode({'material':r['key']}))

            if wants('grammar'):
                rows = await _query(con, f"""SELECT t.id::text AS key,t.title FROM grammar_topics t
                    WHERE t.publication_state='published' AND {_not_deleted('t')} ORDER BY t.title,t.id""")
                for r in rows:
                    add('grammar', r['key'], r['title'], '/app/grammar/'+r['key'])

            if wants('vocabulary'):
                rows = await _query(con, """SELECT slug AS id,label_en AS label,label_uz AS "labelUz"
                    FROM vocabulary_topic_packs WHERE publication_state='published' ORDER BY position,label_en""")
                for pack in available_topic_packs([dict(r) for r in rows]):
                    add('vocabulary', pack['id'], pack['label'],
                        '/app/vocabulary?'+urlencode({'pack':pack['id']}))

            if wants('mock-tests'):
                rows = await _query(con, f"""SELECT t.id::text AS key,t.title FROM mock_tests t
                    JOIN courses c ON c.id=t.course_id WHERE c.slug='ielts'
                    AND t.publication_state='published' AND {_not_deleted('t')}
                    AND coalesce(t.provenance->>'accessLocked','false')<>'true'
                    AND EXISTS(SELECT 1 FROM mock_sections ms WHERE ms.mock_test_id=t.id)
                    ORDER BY t.title,t.id""")
                for r in rows:
                    add('mock-tests', r['key'], r['title'], '/app/mocks?'+urlencode({'testId':r['key']}))

    unique = {item.path:item for item in result}
    if len(unique) > MAX_ENTRIES:
        raise ValueError('seo_catalogue_limit')
    return sorted(unique.values(), key=lambda item: (item.category, item.title.casefold(), item.path))


def material_sitemap(home, entries):
    paths = ['/ielts', *('/ielts/'+category for category in CATEGORIES), *(item.path for item in entries)]
    if len(paths) > 50000:
        raise ValueError('seo_sitemap_limit')
    return ('<?xml version="1.0" encoding="UTF-8"?>\n'
            '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
            ''.join(f'  <url><loc>{xml_escape(home.rstrip("/") + path)}</loc></url>\n' for path in paths) +
            '</urlset>\n')


_STYLE = """html{color-scheme:light dark}*{box-sizing:border-box}
body{margin:0;background:#0a101a;color:#eef4ff;font:16px/1.65 system-ui,-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif}
a{color:#95c4ff;text-underline-offset:3px}a:focus-visible{outline:2px solid #f8c76f;outline-offset:4px}
header,main,footer{max-width:960px;margin:auto;padding:24px}
header{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.brand{color:#eef4ff;font-weight:800;text-decoration:none;letter-spacing:.025em}
h1{font-size:clamp(1.7rem,5vw,2.8rem);line-height:1.2;margin:16px 0}
h2{font-size:1.2rem;margin-top:26px}p{max-width:74ch}nav{font-size:.9rem;color:#b0c0d5}
.panel{padding:clamp(18px,4vw,36px);border:1px solid #354560;border-radius:18px;background:#111d30}
.cta{display:inline-block;color:#071222;background:#a7d4ff;font-weight:800;text-decoration:none;border-radius:10px;padding:12px 20px;margin:8px 8px 8px 0}
ul{padding-left:22px}li{padding:6px 0;overflow-wrap:anywhere}footer{color:#b0c0d5;font-size:.9rem}
"""


def render_catalog_page(home, path, entries, *, preview=False):
    """Return HTML for a known catalogue URL, or None for a real 404."""
    parts = path.split('/')
    category = parts[2] if len(parts) >= 3 else None
    item = None
    if path == '/ielts':
        heading = 'IELTS learning materials'
        description = 'Explore Learners Area IELTS Reading, Listening, Writing, Speaking, Grammar, Vocabulary and Mock Test catalogues. Sign in to study.'
        content = '<h2>Browse IELTS materials</h2><ul>' + ''.join(
            f'<li><a href="/ielts/{cat}">{escape(label)}</a> — {escape(summary)}</li>'
            for cat,(label,summary) in CATEGORIES.items()) + '</ul>'
    elif category not in CATEGORIES:
        return None
    elif len(parts) == 3:
        heading, summary = CATEGORIES[category]
        description = f'{summary} on Learners Area. Find your material by title and sign in to open the full lesson or test.'
        content = '<p><a href="/ielts">All IELTS materials</a></p><h2>Available materials</h2>'
        content += ('<ul>' + ''.join(
            f'<li><a href="{escape(x.path, quote=True)}">{escape(x.title)}</a></li>'
            for x in entries if x.category == category) + '</ul>')
    else:
        item = next((x for x in entries if x.path == path), None)
        if item is None:
            return None
        label = CATEGORIES[category][0]
        heading = f'{item.title} – {label}'
        description = (f'Find {item.title} on Learners Area, an IELTS preparation platform. '
                       'Sign in to access the complete learning material and any available exercises or answers.')
        content = (f'<p><a href="/ielts/{category}">Browse {escape(label)}</a></p>'
                   '<div class="panel"><h2>Sign in required / Kirish talab qilinadi</h2>'
                   '<p>The full material is available only inside the authenticated Learners Area app. '
                   'Your account, enrollment and access rules still apply.</p>'
                   '<p lang="uz">Materialning to‘liq matni, savollari, javoblari va mashqlarini '
                   'ko‘rish uchun hisobingizga kiring.</p>'
                   f'<a class="cta" href="{escape(item.destination, quote=True)}">Open material / Kirish</a>'
                   '<a href="/register">Create an account</a></div>')
    title = heading+' | Learners Area'
    canonical = home.rstrip('/')+path
    robots = 'noindex,nofollow,noarchive' if preview else 'index,follow'
    return (f'<!doctype html><html lang="en"><head><meta charset="utf-8">'
            '<meta name="viewport" content="width=device-width,initial-scale=1">'
            f'<title>{escape(title)}</title>'
            f'<meta name="description" content="{escape(description,quote=True)}">'
            f'<meta name="robots" content="{robots}">'
            f'<link rel="canonical" href="{escape(canonical,quote=True)}">'
            f'<meta property="og:type" content="website"><meta property="og:site_name" content="Learners Area">'
            f'<meta property="og:title" content="{escape(title,quote=True)}">'
            f'<meta property="og:description" content="{escape(description,quote=True)}">'
            f'<meta property="og:url" content="{escape(canonical,quote=True)}">'
            '<link rel="icon" href="/brand/derived/learners-area-tab.png" type="image/png">'
            f'<style>{_STYLE}</style></head><body><header>'
            '<a class="brand" href="/">LEARNERS AREA</a><a href="/login">Sign in / Kirish</a>'
            '</header><main><nav aria-label="Breadcrumb"><a href="/">Home</a> / '
            '<a href="/ielts">IELTS materials</a></nav>'
            f'<h1>{escape(heading)}</h1><p>{escape(description)}</p>{content}</main>'
            '<footer>Learners Area · IELTS preparation in Uzbekistan</footer></body></html>')
