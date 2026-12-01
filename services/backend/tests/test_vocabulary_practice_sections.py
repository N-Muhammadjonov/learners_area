"""Practice modes expose all source sections without borrowing flashcard locks."""
import asyncio
import json
from pathlib import Path
from uuid import UUID

import pytest
from app import vocabulary_flashcard_batches as sections
from app import step19_vocab_games_port as games
from app.step21_vocab_batch import sense_key
from app.vocabulary_game_content import gap_item

ROOT=Path(__file__).resolve().parents[1]
TRAVEL=json.loads((ROOT/'app/vocabulary_travel_pack.json').read_text())[0]['words']
USER=UUID(int=9100)


class SectionConnection:
    def __init__(self):
        self.calls=[]
        self.rows=[{'id':UUID(int=i+1),'due':True,'topic_pack':'travel','sense_key':sense_key(w),
                    'term':w['term'],'part_of_speech':w['partOfSpeech'],'definition_en':w['definitionEn'],
                    'definitionEn':w['definitionEn'],'translationUz':w['translationUz'],
                    'exampleSentence':w['example'],'collocations':w.get('collocations',''),
                    'acceptedTranslations':w.get('acceptedTranslations',[])} for i,w in enumerate(TRAVEL)]
    async def fetch(self,sql,*args):
        self.calls.append((sql,args))
        assert args[0]==USER
        if 'SELECT uv.id,(uv.next_review_at' in sql:
            assert 'uv.user_id=$1' in sql and 'ORDER BY uv.created_at,uv.id' in sql
            return self.rows
        if 'FROM activity_events' in sql:
            if "payload->>'kind'='self'" in sql:return []
            assert "payload->>'verified'='true'" in sql
            assert "payload->>'correct'='true'" in sql
            return [{'eid':str(UUID(int=1))}]
        if 'uv.id=ANY($2::uuid[])' in sql:
            return [r for r in self.rows if r['id'] in args[1]]
        raise AssertionError(sql)


@pytest.mark.parametrize('game',games.GAMES[1:])
def test_last_travel_section_is_available_without_flashcard_self_assessments(game):
    con=SectionConnection()
    response=asyncio.run(sections.read_batch(con,USER,'topic',None,'travel',15,game))
    assert response.status_code==200
    data=json.loads(response.body)
    assert len(data['batches'])==16 and all(g['unlocked'] for g in data['batches'])
    assert data['batchIndex']==15 and data['count']>0
    assert all(312<=UUID(w['id']).int<=324 for w in data['words'])
    assert data['batches'][0]['known']==1
    assert data['flashcardBatchUnlocked'] is False
    assert data['batches'][-1]['label']=='Aholi va davlatlar / Populations and countries'
    assert all('acceptedTranslations' in word for word in data['words'])


@pytest.mark.parametrize('game',games.GAMES[1:])
def test_section_attempts_are_separate_and_keep_existing_round_limits(game):
    base={'gameId':game,'set':'topic','topicPack':'travel'}
    legacy=games.attempt_scope(base)
    first=games.attempt_scope({**base,'batchIndex':0})
    second=games.attempt_scope({**base,'batchIndex':1})
    assert len({legacy['scope'],first['scope'],second['scope']})==3
    assert first['batchIndex']==0 and second['batchIndex']==1
    assert games.attempt_deck_limit(game)==24
    for invalid in (-1,True,'1',1000001):
        assert games.attempt_scope({**base,'batchIndex':invalid}) is None
    assert games.attempt_scope({**base,'set':'due','batchIndex':0}) is None
    answer={**base,'entryId':str(UUID(int=1)),'submission':{'kind':'spelling','text':'word'}}
    assert games.input_valid({**answer,'batchIndex':15})
    assert not games.input_valid({**answer,'set':'due','batchIndex':0})


def test_out_of_range_section_fails_without_returning_another_sections_words():
    con=SectionConnection()
    response=asyncio.run(sections.read_batch(con,USER,'topic',None,'travel',16,'translation'))
    assert response.status_code==404
    assert not any('uv.id=ANY($2::uuid[])' in sql for sql,_ in con.calls)


def test_drift_along_card_teaches_one_literal_travel_sense_and_remains_in_its_section():
    word=next(w for w in TRAVEL if w['term']=='drift along')
    assert word['partOfSpeech']=='verb phrase'
    assert word['translationUz']=='suv oqimi bo‘ylab asta suzib bormoq'
    assert 'flow of water' in word['definitionEn'] and 'without actively steering or paddling' in word['definitionEn']
    prompt,answer=gap_item({**word,'exampleSentence':word['example']})
    assert answer=='drift along'
    assert prompt=='We stopped paddling and let the canoe ______ the river.'
    group=sections.source_groups()[('travel',sense_key(word))]
    assert group[0]==7 and 'Holiday activities' in group[1]
    filename='20261201100000_travel_drift_along_sense.sql'
    sql=(ROOT/'migrations'/filename).read_text()
    assert sense_key(word) in sql
    assert sql==(ROOT.parents[1]/'supabase/migrations'/filename).read_text()
