from playwright.sync_api import sync_playwright
from pathlib import Path
from PIL import Image
import base64,io,math,argparse
args=argparse.ArgumentParser()
args.add_argument('frontend_root',type=Path)
args.add_argument('--chromium',required=True)
opts=args.parse_args()
root=opts.frontend_root.resolve()
html='''<style>body{margin:0}#surface{width:320px;height:320px}canvas{display:block;width:100%;height:100%}</style><div id="surface"></div><script type="module">import{openMascot}from'/js/vendor/riwi-3d/renderer.mjs';window.model=await openMascot(document.querySelector('#surface'),{signal:new AbortController().signal});</script>'''
with sync_playwright() as p:
 b=p.chromium.launch(executable_path=opts.chromium,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 pg=b.new_page(viewport={'width':350,'height':350})
 pg.on('pageerror',lambda err:print(err,flush=True))
 def route(r):
  name=r.request.url.split('fixture.local/',1)[-1]
  if not name:return r.fulfill(body=html,content_type='text/html')
  f=root/name
  if not f.is_file():return r.fulfill(status=404)
  return r.fulfill(path=f,content_type='text/javascript' if f.suffix=='.mjs' else 'model/gltf-binary')
 pg.route('**/*',route)
 pg.goto('http://fixture.local/')
 pg.wait_for_function('window.model!==undefined',timeout=30000)
 frames=[]
 for i in range(32):
  a=2*math.pi*i/32;angle=(360+14*math.sin(a))%360
  data=pg.evaluate('(angle)=>{model.rotate(angle);return document.querySelector("canvas").toDataURL("image/png")}',angle)
  im=Image.open(io.BytesIO(base64.b64decode(data.split(',')[1]))).convert('RGBA')
  # Rendered pixels are independent 3D viewpoints, not transformed static art.
  frames.append(im)
  print(i,round(angle,1),flush=True)
 b.close()
out=root/'images/riwi/idle-motion.webp'
for size in [300,280,260,240,220]:
 imgs=[im.resize((size,size),Image.Resampling.LANCZOS) for im in frames]
 imgs[0].save(out,save_all=True,append_images=imgs[1:],duration=110,loop=0,quality=79,method=4,allow_mixed=True)
 print(size,out.stat().st_size,flush=True)
 if out.stat().st_size<=800000:break
assert out.stat().st_size<1_000_000
