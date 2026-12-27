"""Repackage the existing HD snowball loop. Run with the AVIF and output folder.
Pillow 12.2 with AVIF + WebP support, NumPy. No runtime dependencies.
"""
from io import BytesIO
from itertools import groupby
from pathlib import Path
from struct import pack_into, unpack_from
import sys

import numpy as np
from PIL import Image

# Keep all 88 poses, including both 416 ms flights. Avoid long holds after catches.
delays = (
    [66] * 28 + [62, 58, 52, 46, 41, 37] + [32] * 13 + [37, 42, 47, 51, 53]
    + [52] * 12 + [55, 53, 50, 46, 41, 37] + [32] * 13 + [37, 42, 47, 51, 57]
)


def retime(data):
    """Update both tracks of the supplied AVIF without recompressing its pixels."""
    def positions(tag, count):
        offsets = []
        pos = data.find(tag)
        while pos != -1:
            offsets.append(pos)
            pos = data.find(tag, pos + 4)
        assert len(offsets) == count
        return offsets

    def number(pos):
        return unpack_from('>I', data, pos)[0]

    movie, = positions(b'mvhd', 1)
    assert number(movie + 16) == 1000
    pack_into('>I', data, movie + 20, sum(delays))
    for edit, media, table in zip(positions(b'elst', 2), positions(b'mdhd', 2), positions(b'stts', 2)):
        assert number(edit + 8) == 1 and number(media + 16) == 12000
        pack_into('>I', data, edit + 12, sum(delays))
        pack_into('>I', data, media + 20, sum(delays) * 12)
        runs = [(len(list(group)), ms) for ms, group in groupby(delays)]
        assert number(table + 8) == len(runs)
        for i, (count, ms) in enumerate(runs):
            assert number(table + 12 + i * 8) == count
            pack_into('>I', data, table + 16 + i * 8, ms * 12)


def export(source, output):
    hd = bytearray(source.read_bytes())
    retime(hd)
    frames = []
    with Image.open(BytesIO(hd)) as movie:
        assert movie.n_frames == len(delays) and movie.size == (1080, 1080)
        for i in range(movie.n_frames):
            movie.seek(i)
            pixels = np.array(movie.convert('RGBA').resize((640, 640), Image.Resampling.LANCZOS))
            # Quantize edge coverage only and clear invisible RGB for delta compression.
            alpha = pixels[:, :, 3]
            alpha[:] = ((alpha.astype('uint16') + 21) // 42) * 42
            alpha[alpha >= 250] = 255
            pixels[alpha == 0] = 0
            frames.append(Image.fromarray(pixels))

    small = BytesIO()
    frames[0].save(small, format='WEBP', save_all=True, append_images=frames[1:],
                   duration=delays, quality=30, alpha_quality=55, method=6, loop=0)
    assert len(small.getvalue()) <= 1_000_000 and Image.open(small).n_frames == len(delays)
    output.mkdir(parents=True, exist_ok=True)
    (output / 'idle-motion.avif').write_bytes(hd)
    (output / 'idle-motion.webp').write_bytes(small.getvalue())


if __name__ == '__main__':
    export(Path(sys.argv[1]), Path(sys.argv[2]))
