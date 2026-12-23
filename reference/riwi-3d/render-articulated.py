"""Author transparent renders of independently posed 3D geometry (not rotating art).
Offline process only; input GLB is the approved high-resolution source sculpture.
Usage: python render-articulated.py idle 640 32 OUTPUT_DIR HIGH_RES_GLB CHROMIUM_EXECUTABLE
       python render-articulated.py entry 1200 40 OUTPUT_DIR HIGH_RES_GLB CHROMIUM_EXECUTABLE
The output is PNG frames for encode-articulated.py, never a runtime WebGL turntable."""
from playwright.sync_api import sync_playwright
from pathlib import Path
from PIL import Image
import base64,io,math,sys,json,struct,numpy as np
mode=sys.argv[1] if len(sys.argv)>1 else 'idle'
size=int(sys.argv[2]) if len(sys.argv)>2 else 640
count=int(sys.argv[3]) if len(sys.argv)>3 else 32
out=Path(sys.argv[4] if len(sys.argv)>4 else '/tmp/riwi-idle-frames');out.mkdir(exist_ok=True)
root=Path(__file__).resolve().parents[2]/'frontend/vanilla'
source=Path(sys.argv[5]).resolve()
chromium=sys.argv[6] if len(sys.argv)>6 else None
b=source.read_bytes();n=struct.unpack_from('<I',b,12)[0];j=json.loads(b[20:20+n]);buf=b[n+28:];a=j['accessors'][1];v=j['bufferViews'][a['bufferView']]
p=np.ndarray((a['count'],3),dtype='<i2',buffer=buf,offset=v['byteOffset'],strides=(8,2)).astype(np.float32)/32767*.55
x,y,z=p.T
def smooth(s):
 s=np.clip(s,0,1);return s*s*(3-2*s)
def blend(q,target,w):return q+(target-q)*w[:,None]
def rotate(q,center,axis,theta,w):
 c=np.array(center);v=q-c;a=np.array(axis);a=a/np.linalg.norm(a)
 target=c+v*np.cos(theta)+np.cross(a,v)*np.sin(theta)+np.outer(v@a,a)*(1-np.cos(theta))
 return blend(q,target,w)
lh=smooth((-x-.11)/.11)*smooth((y+.075)/.12)*(1-smooth((y-.12)/.055)*(1-smooth((-x-.215)/.045)*smooth((z-.095)/.035)))*(1-smooth((y-.30)/.055))
lf=lh*smooth((y-.035)/.105)*smooth((-x-.205)/.035)
rh=smooth((x-.12)/.12)*smooth((y+.19)/.10)*(1-smooth((y-.08)/.115))
rf=rh*smooth((x-.235)/.09)
head=smooth((y-.135)/.095)*(1-lh)
upper=smooth((y+.27)/.18)
torso=upper*(1-.75*(lh+rh).clip(0,1))
knee=smooth((y+.48)/.15)*(1-smooth((y+.18)/.13))
anchor=(x<-.27)&(y>.20)&(z>.10)
def pose(t):
 phase=2*math.pi*t;wave=math.sin(phase)
 if mode=='entry':
  wind=math.sin(math.pi*min(1,t/.5));throw=smooth((t-.48)/.24);returning=smooth((t-.78)/.20)
  armA=-.25*wind+.68*throw-.54*returning;fore=.18*wind-.7*throw+.49*returning
  bob=.025*wind-.03*throw;tilt=.05*wind-.09*throw+.07*returning
 else:
  armA=.13*wave-.09;fore=.23*math.sin(phase*2-.4)+.1;bob=.016*(1-math.cos(phase));tilt=.065*math.sin(phase+.5)
 q=p.copy()
 q=rotate(q,[-.24,.06,.08],[0,0,1],fore,lf)
 q=rotate(q,[-.108,.065,.045],[0,0,1],armA,lh)
 q=rotate(q,[-.108,.065,.045],[1,0,0],-.11*wave,lh)
 q=rotate(q,[.255,-.015,.075],[0,0,1],-.20*math.sin(phase+.6),rf)
 q=rotate(q,[.13,.04,.03],[0,0,1],-.09+.15*math.sin(phase+.25),rh)
 q=rotate(q,[.13,.04,.03],[1,0,0],.08*wave,rh)
 q=rotate(q,[-.025,.135,.02],[0,0,1],tilt*1.35,head)
 q=rotate(q,[-.025,.135,.02],[1,0,0],.045*math.sin(phase-.6),head)
 q=rotate(q,[.025,-.10,.06],[0,0,1],-.025*wave,torso)
 q[:,1]+=bob*upper;q[:,0]+=.010*wave*knee
 ctr=q[anchor].mean(0)
 launch=smooth((t-.61)/.37)
 ball=[float(ctr[0]*(1-launch)),float(ctr[1]*(1-launch)+.02),float(ctr[2]+.10+1.35*launch),float(.11*(1+6*launch))]
 return (q/.55).astype('<f4'),ball
# The original committed renderer supplies real WebGL and glTF loader. Expose an
# authoring-only point for injecting mesh poses; no modified renderer is shipped.
bundle=(root/'js/vendor/riwi-3d/renderer.mjs').read_text()
bundle=bundle.replace('if(h.byteLength>1e6)throw Error("model exceeds budget");','')
bundle=bundle.replace('n.setPixelRatio(Math.min(globalThis.devicePixelRatio||1,1.5))','n.setPixelRatio(1)')
bundle=bundle.replace('n.render(i,f)','n.render(i,f)')
bundle=bundle.replace('b*2.3','b*2.05')
needle='let _=0;return s.append(n.domElement)'
assert needle in bundle
rig="""let _=0;
const gmesh=d.scene.children.find(w=>w.isMesh)||(()=>{let found;d.scene.traverse(w=>{if(w.isMesh&&!found)found=w});return found})();
gmesh.material.emissiveMap=gmesh.material.map;gmesh.material.emissive.setHex(0xffffff);gmesh.material.emissiveIntensity=.22;gmesh.material.roughness=.72;
const sphere=new Ht(),pos=[],norm=[],cols=[],tri=[];
for(let r=0;r<=36;r++)for(let k=0;k<=64;k++){const th=r*Math.PI/36,ph=k*2*Math.PI/64,x=Math.sin(th)*Math.cos(ph),y=Math.cos(th),z=Math.sin(th)*Math.sin(ph);const m=.97+.025*Math.sin(x*41+y*37+z*59)+.018*Math.sin(x*89-y*47+z*21);pos.push(x*m,y*m,z*m);norm.push(x,y,z);const grain=.96+.036*Math.sin(x*141+y*79+z*112);cols.push(.77*grain,.92*grain,1*grain)}
for(let r=0;r<36;r++)for(let k=0;k<64;k++){let a=r*65+k,b=a+65;tri.push(a,b,a+1,a+1,b,b+1)}
sphere.setAttribute('position',new Vt(pos,3));sphere.setAttribute('normal',new Vt(norm,3));sphere.setAttribute('color',new Vt(cols,3));sphere.setIndex(tri);
const ballmesh=new St(sphere,new mi({vertexColors:true,roughness:.78,metalness:0,emissive:0x739bc9,emissiveIntensity:.12,side:2}));ballmesh.visible=false;i.add(ballmesh);
globalThis.articulate=({data,ball})=>{
 const src=Uint8Array.from(atob(data),c=>c.charCodeAt(0));const xyz=new Float32Array(src.buffer);const a=gmesh.geometry.attributes.position;
 if(a.count*3!==xyz.length)throw Error('pose count mismatch '+a.count);
 for(let k=0;k<a.count;k++)a.setXYZ(k,xyz[k*3],xyz[k*3+1],xyz[k*3+2]);
 a.needsUpdate=true;
 ballmesh.visible=!!ball;if(ball){ballmesh.position.set(...ball.slice(0,3));ballmesh.scale.setScalar(ball[3])}
 E();return n.domElement.toDataURL('image/png');
};
return s.append(n.domElement)"""
bundle=bundle.replace(needle,rig)
html=f'''<style>body{{margin:0}}#surface{{width:{size}px;height:{size}px}}canvas{{display:block;width:100%;height:100%}}</style><div id="surface"></div><script type="module">import{{openMascot}}from'/rig.mjs';window.model=await openMascot(document.querySelector('#surface'),{{signal:new AbortController().signal}});</script>'''
with sync_playwright() as pw:
 browser=pw.chromium.launch(executable_path=chromium,headless=True,args=['--no-sandbox','--disable-dev-shm-usage','--use-angle=swiftshader','--enable-unsafe-swiftshader'])
 pg=browser.new_page(viewport={'width':size,'height':size})
 pg.on('pageerror',lambda e:print(e,flush=True))
 def route(r):
  name=r.request.url.split('fixture.local/',1)[-1]
  if not name:return r.fulfill(body=html,content_type='text/html')
  if name=='rig.mjs':return r.fulfill(body=bundle,content_type='text/javascript')
  if name=='images/riwi/mascot-idle.glb':return r.fulfill(path=source,content_type='model/gltf-binary')
  return r.fulfill(status=404)
 pg.route('**/*',route);pg.goto('http://fixture.local/')
 pg.wait_for_function('window.model!==undefined',timeout=90000)
 for k in range(count):
  q,ball=pose(k/(count-1 if mode=='entry' else count))
  data=pg.evaluate('(p)=>articulate(p)',{'data':base64.b64encode(q.tobytes()).decode(),'ball':ball if mode=='entry' else None})
  im=Image.open(io.BytesIO(base64.b64decode(data.split(',')[1]))).convert('RGBA')
  im.save(out/f'{k:03}.png',compress_level=1)
  print(mode,k,im.getbbox(),flush=True)
 browser.close()
