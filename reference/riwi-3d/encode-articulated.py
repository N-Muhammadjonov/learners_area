"""Encode native high-resolution 3D render frames for web, under 1 MB each.
Usage: python encode-articulated.py IDLE_FRAMES ENTRY_FRAMES ASSET_DIRECTORY.
The alpha plane is preserved; an otherwise unused magenta RGB background
supports older decoders that omit VP9 alpha, without keying the character."""
from pathlib import Path
from PIL import Image
import numpy as np
from scipy.ndimage import distance_transform_edt
import subprocess, tempfile, sys
idle, entry, assets = map(Path, sys.argv[1:4]);assets.mkdir(exist_ok=True)
if "--entry-only" not in sys.argv:
    frames=[Image.open(p).convert('RGBA') for p in sorted(idle.glob('*.png'))]
    assert len(frames)==32 and all(f.size==(640,640) for f in frames)
    for quality in [92,87,83,78]:
        f=assets/'idle-motion.webp'
        frames[0].save(f,save_all=True,append_images=frames[1:],duration=90,loop=0,quality=quality,method=3,allow_mixed=True)
        if f.stat().st_size<=1_000_000:break
    else: raise ValueError('idle animation exceeds budget')
    frames[0].save(assets/'idle.webp',quality=94,method=4)
    print('Idle motion bytes:',f.stat().st_size,flush=True)

shots=sorted(entry.glob('*.png'))
assert len(shots)==40
poster=Image.open(shots[0]).convert('RGBA').resize((1000,1000),Image.Resampling.LANCZOS)
for quality in [92,87,82,77]:
    poster.save(assets/'companion.webp',quality=quality,method=3)
    if (assets/'companion.webp').stat().st_size<=100_000:break
else:raise ValueError('welcome poster exceeds budget')
# Preserve straight-alpha RGB values for visible pixels, but give an explicit
# chroma key to invisible pixels if a legacy VP9 decoder discards the alpha.
with tempfile.TemporaryDirectory(prefix='riwi-encode-') as directory:
    d=Path(directory)
    for i,shot in enumerate(shots):
        data=np.array(Image.open(shot).convert('RGBA'))
        assert data.shape==(1200,1200,4)
        transparent=data[:,:,3]==0
        # Chroma-subsampling averages neighboring RGB even where alpha is zero.
        # Extrude the closest visible color four pixels outside the silhouette
        # without changing alpha. Keep the unused magenta key outside that
        # narrow edge region, so legacy decoders can still remove the backdrop.
        if np.any(transparent) and np.any(~transparent):
            distance,nearest=distance_transform_edt(transparent,return_indices=True)
            edge=transparent&(distance<=4)
            data[edge,:3]=data[nearest[0][edge],nearest[1][edge],:3]
            data[transparent&~edge,:3]=[236,0,201]
        elif np.all(transparent):data[:,:,:3]=[236,0,201]
        Image.fromarray(data,'RGBA').save(d/f'{i:03d}.png',compress_level=1)
    for crf in [28,32,36,40]:
        dst=assets/'welcome.webm'
        subprocess.run(['ffmpeg','-v','error','-y','-framerate','18','-i',str(d/'%03d.png'),'-c:v','libvpx-vp9','-pix_fmt','yuva420p','-b:v','0','-crf',str(crf),'-deadline','good','-cpu-used','4','-row-mt','1','-threads','4','-auto-alt-ref','0',str(dst)],check=True)
        print('Entrance CRF',crf,'bytes',dst.stat().st_size,flush=True)
        if dst.stat().st_size<=1_000_000:break
    else:raise ValueError('entrance clip exceeds budget')
