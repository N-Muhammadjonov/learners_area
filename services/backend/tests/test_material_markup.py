"""Keep approved presentation and strip answer data from lesson markup."""

from app.listening_exam_visuals import clean_paper
from app.step17_speaking_write_port import clean_html


def test_listening_choice_codes_survive_but_text_fields_start_empty():
    html = clean_paper(
        '<input class="answer" value="B" type="text"><input value="1234">'
        '<input type="radio" value="A"><input type="checkbox" value="BC" checked>'
        '<select><option value="D" selected>North</option></select>'
    )
    assert '<input class="answer" type="text">' in html
    assert html.count('value=') == 3
    assert '<input type="radio" value="A">' in html
    assert '<input type="checkbox" value="BC">' in html
    assert '<option value="D">North</option>' in html


def test_listening_paper_links_and_diagrams_use_only_approved_attributes():
    html = clean_paper(
        '<a href="https://t.me/LEARNERS_AREA">Class</a><a href="/other">Other</a>'
        '<img src="/other.png" alt="Map"><svg viewBox="0 0 20 20">'
        '<circle cx="2" cy="3" r="1"/></svg><span data-q="1" data-answer="B">1</span>'
    )
    assert html.count('href=') == 1 and 'https://t.me/LEARNERS_AREA' in html
    assert 'src=' not in html and 'data-answer' not in html
    assert 'viewBox="0 0 20 20"' in html and '<circle' in html and 'data-q="1"' in html


def test_speaking_support_preserves_text_and_tables_without_links_or_media():
    html = clean_html(
        '<p style="font-size: 14px; position: fixed">Hello <strong>class</strong></p>'
        '<a href="/help">Help</a><img src="/logo.png">'
        '<table><tr><td colspan="2">Words</td></tr></table>'
    )
    assert 'font-size:14px' in html.replace(' ', '')
    assert '<strong>class</strong>' in html and '<td colspan="2">Words</td>' in html
    assert 'Help' in html
    assert all(item not in html for item in ('position:', 'href=', '<a ', '<img'))
