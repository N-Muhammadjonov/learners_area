"""Bounded text PDF writer shared by the two document exports.

PDFium is already the application's PDF engine. Use its embedded Unicode
TrueType fonts and serialize native operations across both export paths.
"""
from __future__ import annotations

import ctypes
import io
import re
import threading
from contextlib import contextmanager
from functools import lru_cache
from pathlib import Path

PDF_LOCK = threading.RLock()
DEFAULT_FONT = Path(__file__).resolve().parents[1] / 'assets/fonts/DejaVuSans.ttf'


@lru_cache(maxsize=4)
def font_metrics(path: str):
    from fontTools.ttLib import TTFont
    data = Path(path).read_bytes()
    with TTFont(io.BytesIO(data)) as font:
        cmap = font.getBestCmap()
        widths = {char: font['hmtx'][name][0] for char, name in cmap.items()}
        return data, widths, font['head'].unitsPerEm, font['hmtx']['.notdef'][0]


def wrap_text(text, width, size, metrics):
    _, widths, units, fallback = metrics
    limit = width * units / size
    line, used = '', 0
    for token in re.findall(r'\S+\s*|\s+', text):
        token_width = sum(widths.get(ord(ch), fallback) for ch in token)
        if line and used + token_width > limit:
            yield line.rstrip()
            line, used = '', 0
        if token_width <= limit:
            line += token
            used += token_width
        else:
            for ch in token:
                char_width = widths.get(ord(ch), fallback)
                if line and used + char_width > limit:
                    yield line.rstrip()
                    line, used = '', 0
                line += ch
                used += char_width
    yield line.rstrip()


class TextPdf:
    def __init__(self, document, raw, font):
        self.document, self.raw, self.font = document, raw, font
        self.page = None

    def new_page(self):
        self.close_page()
        self.page = self.document.new_page(595, 842)

    def close_page(self):
        if self.page is not None:
            try:
                self.page.gen_content()
            finally:
                self.page.close()
                self.page = None

    def draw(self, text, x, y, size, color=(31, 36, 59)):
        if not text:
            return
        r = self.raw
        obj = r.FPDFPageObj_CreateTextObj(self.document.raw, self.font, size)
        if not obj:
            raise ValueError('pdf_text_creation_failed')
        inserted = False
        try:
            encoded = text.encode('utf-16-le') + b'\x00\x00'
            buf = (ctypes.c_ushort * (len(encoded)//2)).from_buffer_copy(encoded)
            if not r.FPDFText_SetText(obj, buf) or not r.FPDFPageObj_SetFillColor(obj, *color, 255):
                raise ValueError('pdf_text_creation_failed')
            r.FPDFPageObj_Transform(obj, 1, 0, 0, 1, x, y)
            if not r.FPDFPage_InsertObject(self.page.raw, obj):
                raise ValueError('pdf_text_creation_failed')
            inserted = True
        finally:
            if not inserted:
                r.FPDFPageObj_Destroy(obj)


def subset_font(data, characters):
    """Embed only needed glyphs; preserve Unicode cmap and font metrics."""
    from fontTools import subset
    from fontTools.ttLib import TTFont
    with TTFont(io.BytesIO(data)) as font:
        options = subset.Options()
        options.drop_tables += ['FFTM']
        subsetter = subset.Subsetter(options=options)
        subsetter.populate(unicodes={ord(ch) for ch in characters})
        subsetter.subset(font)
        out = io.BytesIO()
        font.save(out)
        return out.getvalue()


@contextmanager
def text_pdf(path=DEFAULT_FONT, *, characters=None):
    import pypdfium2 as pdfium
    raw = pdfium.raw
    data = font_metrics(str(path))[0]
    if characters is not None:
        data = subset_font(data, characters)
    with PDF_LOCK, pdfium.PdfDocument.new() as document:
        buffer = (ctypes.c_ubyte * len(data)).from_buffer_copy(data)
        font = raw.FPDFText_LoadFont(document.raw, buffer, len(data), raw.FPDF_FONT_TRUETYPE, 1)
        if not font:
            raise ValueError('pdf_font_load_failed')
        writer = TextPdf(document, raw, font)
        try:
            yield writer
        finally:
            try:
                writer.close_page()
            finally:
                raw.FPDFFont_Close(font)


def finish_pdf(writer, title, author):
    from pypdf import PdfWriter
    writer.close_page()
    stream = io.BytesIO()
    writer.document.save(stream)
    stream.seek(0)
    # Metadata is retained; reader is operating on our own generated PDF only.
    out = io.BytesIO()
    with PdfWriter(clone_from=stream) as result:
        result.add_metadata({'/Title': title, '/Author': author, '/Creator': author})
        result.write(out)
    return out.getvalue()
