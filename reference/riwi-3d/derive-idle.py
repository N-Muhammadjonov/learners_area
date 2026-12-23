"""Derive a snow-free closed glove mesh from the approved sculpt.
Quantization keeps the web mesh below the original 1 MB budget."""
import io, json, struct, argparse
from pathlib import Path
import numpy as np
from PIL import Image,ImageDraw,ImageFilter
args=argparse.ArgumentParser()
args.add_argument('source',type=Path,help='Approved RIWI-sculpt-detailed.glb')
args.add_argument('output',type=Path,help='Target images/riwi directory')
opts=args.parse_args()
out=opts.output
b=opts.source.read_bytes()
n=struct.unpack_from('<I',b,12)[0];doc=json.loads(b[20:20+n]);buf=b[20+n+8:]
def arr(i,typ,size):
 ac=doc['accessors'][i];v=doc['bufferViews'][ac['bufferView']]
 return np.frombuffer(buf,dtype=typ,count=ac['count']*size,offset=v.get('byteOffset',0)+ac.get('byteOffset',0)).reshape(-1,size).copy()
v=arr(1,'<f4',3);uv=arr(2,'<f4',2);faces=arr(0,'<u4',1).reshape(-1,3)
# Limit to the lifted glove, never touch the head, arm, jacket or shoes.
def smooth(x): 
 x=np.clip(x,0,1);return x*x*(3-2*x)
x,y,z=v.T
region=smooth((-x-.205)/.045)*smooth((y-.208)/.06)*smooth((z-.025)/.13)
# Collapse the oversized snowball form into a tighter closed fist rather than
# hiding or cropping the original three-dimensional arm.
w=region[:,None]
center=np.array([-.287,.22,.17]); shrink=np.array([.78,.48,.70])
new=v+(center+(v-center)*shrink-v)*w
# Weld coincident UV split vertices for smooth normals.
_,inv=np.unique(np.round(v,6),axis=0,return_inverse=True)
fn=np.cross(new[faces[:,1]]-new[faces[:,0]],new[faces[:,2]]-new[faces[:,0]])
normal=np.zeros((inv.max()+1,3),np.float32)
for k in range(3):np.add.at(normal,inv[faces[:,k]],fn)
norm=normal[inv];norm/=np.maximum(np.linalg.norm(norm,axis=1,keepdims=True),1e-10)
iv=doc['bufferViews'][doc['images'][0]['bufferView']]
texture=Image.open(io.BytesIO(buf[iv.get('byteOffset',0):iv.get('byteOffset',0)+iv['byteLength']])).convert('RGB')
W,H=texture.size
mask=Image.new('L',(W,H),0);draw=ImageDraw.Draw(mask)
for f in faces:
 weight=float(region[f].mean())
 if weight>.015:draw.polygon([(float(uv[i,0]*W),float(uv[i,1]*H)) for i in f],fill=round(weight*255))
mask=np.asarray(mask.filter(ImageFilter.GaussianBlur(.8))).astype(np.float32)/255
tex=np.asarray(texture).astype(np.float32)/255
light=tex.mean(axis=2)
# Glove matches original dark teal material, retaining the cloth's shading.
glove=np.stack([.045+.12*light,.16+.38*light,.21+.39*light],axis=-1)
weight=mask*np.clip((light-.23)/.43,0,1)
tex=tex*(1-weight[...,None])+glove*weight[...,None]
texture=Image.fromarray((np.clip(tex,0,1)*255).astype('uint8'))
jpeg=io.BytesIO();texture.resize((768,768),Image.Resampling.LANCZOS).save(jpeg,'JPEG',quality=78,optimize=True,subsampling=2)
# KHR_mesh_quantization is supported by the existing loader; node scale restores
# precise world dimensions after signed-normalized position storage.
extent=.55
pos=np.zeros((len(v),4),dtype='<i2');pos[:,:3]=np.round(new/extent*32767).astype('<i2')
nor=np.zeros((len(v),4),dtype='i1');nor[:,:3]=np.round(np.clip(norm,-1,1)*127).astype('i1')
texcoord=np.round(np.clip(uv,0,1)*65535).astype('<u2')
payload=bytearray();views=[];acc=[]
def add(raw,component,count,kind,normalized=False,minmax=None,target=None,stride=None):
 while len(payload)%4:payload.append(0)
 view={'buffer':0,'byteOffset':len(payload),'byteLength':len(raw)}
 if target:view['target']=target
 if stride:view['byteStride']=stride
 payload.extend(raw);views.append(view)
 if component is None:return len(views)-1
 a={'bufferView':len(views)-1,'componentType':component,'count':count,'type':kind}
 if normalized:a['normalized']=True
 if minmax:a['min'],a['max']=minmax
 acc.append(a);return len(acc)-1
idx=add(faces.astype('<u2').tobytes(),5123,faces.size,'SCALAR',target=34963)
p=add(pos.tobytes(),5122,len(v),'VEC3',True,(pos[:,:3].min(0).tolist(),pos[:,:3].max(0).tolist()),34962,8)
nm=add(nor.tobytes(),5120,len(v),'VEC3',True,target=34962,stride=4)
u=add(texcoord.tobytes(),5123,len(v),'VEC2',True,target=34962)
image=add(jpeg.getvalue(),None,0,None)
while len(payload)%4:payload.append(0)
j={'asset':{'version':'2.0','generator':'Learners Area snow-free RIWI sculpt'},'extensionsUsed':['KHR_mesh_quantization'],'extensionsRequired':['KHR_mesh_quantization'],
   'scene':0,'scenes':[{'nodes':[0]}],'nodes':[{'name':'RIWI idle glove','mesh':0,'scale':[extent]*3}],
   'meshes':[{'primitives':[{'attributes':{'POSITION':p,'NORMAL':nm,'TEXCOORD_0':u},'indices':idx,'material':0}]}],
   'materials':[{'name':'RIWI sculpted material','pbrMetallicRoughness':{'baseColorTexture':{'index':0},'metallicFactor':0,'roughnessFactor':.85}}],
   'textures':[{'source':0}],'images':[{'bufferView':image,'mimeType':'image/jpeg'}],
   'accessors':acc,'bufferViews':views,'buffers':[{'byteLength':len(payload)}]}
js=json.dumps(j,separators=(',',':')).encode();js+=b' '*((-len(js))%4)
body=struct.pack('<I4s',len(js),b'JSON')+js+struct.pack('<I4s',len(payload),b'BIN\0')+payload
glb=struct.pack('<4sII',b'glTF',2,len(body)+12)+body
out.mkdir(exist_ok=True);(out/'mascot-idle.glb').write_bytes(glb)
print('Idle GLB bytes',len(glb),'vertices',len(v),'triangles',len(faces),'glove affected',int((region>.5).sum()))
assert len(glb)<1_000_000
