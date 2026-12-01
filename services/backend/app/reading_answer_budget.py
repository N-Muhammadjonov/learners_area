"""Versioned Reading word and number limits shared by exam and Mock grading."""
import re
from .js_text import words

NUMBER_TOKEN = re.compile(r'[+-]?[0-9]+(?:[.,:/-][0-9]+)*(?:%|st|nd|rd|th)?\.?', re.I | re.ASCII)


def exceeds_word_budget(answer, limit, constraints):
    tokens = words(answer)
    if constraints.get('word_budget') != 'words_and_number':
        return len(tokens) > limit
    numbers = sum(bool(NUMBER_TOKEN.fullmatch(token)) for token in tokens)
    return numbers > int(constraints.get('number_allowed') is True) or len(tokens) - numbers > limit
