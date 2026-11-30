"""Protect live learner references when an author replaces assessment items."""

import json


class LearnerHistoryConflict(Exception):
    def __init__(self):
        super().__init__('This content has learner responses. Keep the existing items or publish a separate revision.')


def equivalent_items(rows, items, fields):
    def stored_value(row, database_key):
        value = row[database_key]
        if database_key in {'accepted_alternatives', 'notes', 'target_lexical_items', 'options'} and isinstance(value, str):
            return json.loads(value)
        return value

    return len(rows) == len(items) and all(
        all(stored_value(row, database_key) == item[input_key] for database_key, input_key in fields)
        for row, item in zip(rows, items)
    )


async def save_translation_sentences(conn, set_id, sentences):
    fields = (
        ('position', 'position'), ('uzbek_source', 'uzbekSource'), ('model_english', 'modelEnglish'),
        ('accepted_alternatives', 'acceptedAlternatives'), ('notes', 'notes'),
        ('target_lexical_items', 'targetLexicalItems'),
    )
    await conn.fetchval('SELECT id FROM writing_translation_sets WHERE id=$1 FOR UPDATE', set_id)
    rows = await conn.fetch(
        'SELECT * FROM writing_translation_sentences WHERE set_id=$1 ORDER BY position FOR UPDATE', set_id)
    sentences = sorted(sentences, key=lambda item: item['position'])
    if equivalent_items(rows, sentences, fields):
        return
    # Existing attempts may still submit an answer against the original sentence IDs.
    if await conn.fetchval('SELECT EXISTS(SELECT 1 FROM writing_translation_attempts WHERE set_id=$1)', set_id):
        raise LearnerHistoryConflict()
    await conn.execute('DELETE FROM writing_translation_sentences WHERE set_id=$1', set_id)
    await conn.executemany('''INSERT INTO writing_translation_sentences
        (set_id,position,uzbek_source,model_english,accepted_alternatives,notes,target_lexical_items)
        VALUES($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb)''', [
            (set_id, x['position'], x['uzbekSource'], x['modelEnglish'], json.dumps(x['acceptedAlternatives']),
             json.dumps(x['notes']), json.dumps(x['targetLexicalItems']))
            for x in sentences
        ])


async def save_grammar_exercises(conn, topic_id, exercises):
    fields = (
        ('order', 'order'), ('prompt_text', 'promptText'), ('options', 'options'),
        ('correct_option', 'correctOption'), ('explanation', 'explanation'),
    )
    rows = await conn.fetch(
        'SELECT * FROM grammar_exercises WHERE topic_id=$1 ORDER BY "order" FOR UPDATE', topic_id)
    exercises = [{**item, 'order': index} for index, item in enumerate(exercises, 1)]
    if equivalent_items(rows, exercises, fields):
        return
    if rows and await conn.fetchval(
        'SELECT EXISTS(SELECT 1 FROM grammar_attempts WHERE exercise_id=ANY($1::uuid[]))',
        [row['id'] for row in rows],
    ):
        raise LearnerHistoryConflict()
    await conn.execute('DELETE FROM grammar_exercises WHERE topic_id=$1', topic_id)
    await conn.executemany('''INSERT INTO grammar_exercises(topic_id,"order",prompt_text,options,correct_option,explanation)
        VALUES($1,$2,$3,$4::jsonb,$5,$6)''', [
            (topic_id, x['order'], x['promptText'], json.dumps(x['options']), x['correctOption'], x['explanation'])
            for x in exercises
        ])
