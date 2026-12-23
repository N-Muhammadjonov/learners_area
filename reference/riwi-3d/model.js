import * as THREE from 'three';
import { GLTFExporter } from './vendor/examples/jsm/exporters/GLTFExporter.js';
const renderer=new THREE.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});
renderer.setSize(440,680);renderer.setPixelRatio(1);renderer.setClearColor(0x000000,0);renderer.outputColorSpace=THREE.SRGBColorSpace;renderer.toneMapping=THREE.ACESFilmicToneMapping;renderer.toneMappingExposure=1.05;document.body.append(renderer.domElement);
const scene=new THREE.Scene();
const camera=new THREE.PerspectiveCamera(32,440/680,.1,100);camera.position.set(.49,2.19,7.6);camera.lookAt(0,1.77,0);
scene.add(new THREE.HemisphereLight(0xc9eaff,0x25304f,1.33));
function light(color,intensity,x,y,z){const l=new THREE.DirectionalLight(color,intensity);l.position.set(x,y,z);scene.add(l)}
light(0xfff4d9,3.1,-3,5,5);light(0x32cfff,2.2,3,3,-2);light(0xc9ddff,.65,4,1,4);
const model=new THREE.Group();model.name='RIWI original winter companion';scene.add(model);
const mats={};function mat(name,color,rough=.55,metal=.0){const m=new THREE.MeshStandardMaterial({color,roughness:rough,metalness:metal});m.name=name;mats[name]=m;return m;}
const blue=mat('Cobalt plush',0x0955bf,.75),bright=mat('Sky blue muzzle',0x297fd0,.73),shadow=mat('Deep cobalt',0x1044a3,.8),teal=mat('Arctic mint',0x10c6c3,.48),tealDark=mat('Ocean mint',0x0e9dba,.57),navy=mat('Puffer fabric',0x102044,.74),pant=mat('Charcoal fabric',0x253754,.88),sole=mat('Rubber soles',0x142044,.63),white=mat('Cream sneaker',0xe5f5ff,.63),ivory=mat('Eye white',0xfffdf4,.33),amber=mat('Honey iris',0xeaa129,.39),pupil=mat('Dark expressive eyes',0x111b31,.31),nose=mat('Obsidian nose',0x111a35,.37),snow=mat('Snow',0xe3f7ff,.93),ice=mat('Ice shade',0xaedaff,.8),silver=mat('Zipper',0xb9d9ea,.4,.3);
const sph=new THREE.SphereGeometry(1,24,16),little=new THREE.SphereGeometry(1,16,12);
function ell(parent,name,material,x,y,z,sx,sy,sz,rz=0,ry=0,geo=sph){const m=new THREE.Mesh(geo,material);m.name=name;m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.rotation.z=rz;m.rotation.y=ry;parent.add(m);return m;}
function link(parent,name,material,a,b,r1,r2=r1){a=new THREE.Vector3(...a);b=new THREE.Vector3(...b);const d=b.clone().sub(a);const mesh=new THREE.Mesh(new THREE.CylinderGeometry(r2,r1,d.length(),18,1,false),material);mesh.name=name;mesh.position.copy(a).add(b).multiplyScalar(.5);mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),d.normalize());parent.add(mesh);return mesh;}
function line(parent,name,material,coords,r=.027){const path=new THREE.CatmullRomCurve3(coords.map(p=>new THREE.Vector3(...p)));const m=new THREE.Mesh(new THREE.TubeGeometry(path,20,r,8,false),material);m.name=name;parent.add(m);return m;}
function tuft(parent,name,material,points,rad){const c=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p))),N=18,K=12,frames=c.computeFrenetFrames(N,false),pos=[],idx=[];for(let i=0;i<=N;i++){let t=i/N,p=c.getPointAt(t),r=rad*Math.pow(Math.sin(Math.PI*(.18+.82*t)),.85)*(1-.44*t);r=Math.max(.003,r);for(let j=0;j<K;j++){let a=j/K*Math.PI*2,v=p.clone().addScaledVector(frames.normals[i],Math.cos(a)*r).addScaledVector(frames.binormals[i],Math.sin(a)*r*.77);pos.push(v.x,v.y,v.z);if(i<N){let n=i*K+j,k=i*K+(j+1)%K;idx.push(n,k,n+K,k,k+K,n+K)}}}let g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();let m=new THREE.Mesh(g,material);m.name=name;parent.add(m);return m;}
const root=new THREE.Group();root.name='CharacterRig';model.add(root);
// compact body and jacket with a slightly oversized head
ell(root,'torso',blue,0,1.53,0,.39,.51,.28);
ell(root,'jacket left',navy,-.265,1.54,.025,.22,.47,.29,-.08);ell(root,'jacket right',navy,.265,1.54,.025,.22,.47,.29,.08);
for(const sign of [-1,1]){line(root,'mint jacket edge',teal,[[sign*.12,1.98,.245],[sign*.15,1.74,.30],[sign*.18,1.39,.29],[sign*.19,1.16,.19]],.024);line(root,'pocket zip',teal,[[sign*.31,1.58,.26],[sign*.25,1.38,.28]],.022);ell(root,'zip pull',silver,sign*.245,1.37,.30,.035,.055,.025,0,0,little);ell(root,'raised collar',navy,sign*.20,1.99,.07,.16,.16,.25,sign*.22);}
for(const sign of [-1,1]){for(let i=0;i<13;i++)ell(root,'zip teeth',silver,sign*(.137+i*.003),1.87-i*.048,.312,.018,.011,.015,0,0,little);line(root,'quilt seam upper',shadow,[[sign*.25,1.75,.28],[sign*.35,1.73,.235],[sign*.42,1.71,.13]],.013);line(root,'quilt seam lower',shadow,[[sign*.25,1.30,.24],[sign*.34,1.32,.21],[sign*.40,1.36,.12]],.013);}
ell(root,'badge',teal,-.30,1.73,.278,.065,.066,.02,0,0,little);
line(root,'badge book',navy,[[-.34,1.74,.30],[-.30,1.71,.303],[-.26,1.74,.30]],.011);
ell(root,'waist',pant,0,1.13,0,.36,.2,.24);
// cargo trousers and chunky winter sneakers
for(const sign of [-1,1]){ell(root,'upper cargo leg',pant,sign*.25,.94,0,.225,.40,.23,sign*.26);ell(root,'lower cargo leg',pant,sign*.36,.59,.015,.20,.32,.19,sign*.11);ell(root,'cargo pocket',navy,sign*.37,.88,.19,.13,.19,.06,sign*.16);ell(root,'pocket accent',teal,sign*.38,.96,.245,.065,.032,.03,sign*.26);ell(root,'cuff',navy,sign*.37,.39,.03,.19,.12,.19);ell(root,'boot base',sole,sign*.38,.20,.13,.255,.12,.355);ell(root,'boot upper',white,sign*.38,.29,.15,.24,.13,.32);ell(root,'boot tongue',navy,sign*.38,.39,.04,.19,.17,.21);ell(root,'strap',teal,sign*.38,.40,.18,.23,.066,.17);ell(root,'bumper',sole,sign*.38,.20,.35,.225,.085,.14);for(let i=0;i<2;i++)line(root,'shoe lace',white,[[sign*.38-.12,.34-i*.025,.24+i*.045],[sign*.38,.355-i*.025,.28+i*.045],[sign*.38+.12,.34-i*.025,.24+i*.045]],.021);}
// blue arctic tufted creature, original facial silhouette
const head=new THREE.Group();head.name='Head';head.position.set(0,2.38,.01);root.add(head);
ell(head,'head',blue,0,.11,0,.65,.58,.50);ell(head,'soft face',bright,0,-.12,.32,.50,.30,.265);
for(const s of [-1,1]){
 const ear=ell(head,'ear outer',blue,s*.46,.51,-.045,.24,.31,.17,-s*.33);ell(head,'ear lining',shadow,s*.46,.52,.092,.155,.225,.085,-s*.33);ell(head,'ear velvet',tealDark,s*.46,.53,.137,.10,.14,.045,-s*.33);
 for(let i=0;i<3;i++)tuft(head,'cheek ruff',i===1?tealDark:blue,[[s*(.48-i*.015),.20-i*.18,-.09],[s*(.67-i*.012),.10-i*.16,-.07],[s*(.79-i*.045),-.02-i*.19,-.25]],.16-i*.014);
 ell(head,'eye socket',shadow,s*.245,.18,.413,.237,.284,.117,s*.10);
 ell(head,'eye ivory',ivory,s*.237,.17,.49,.189,.239,.082,s*.10);
 ell(head,'iris',amber,s*.218,.165,.562,.091,.154,.043,s*.02);
 ell(head,'pupil',pupil,s*.216,.171,.598,.055,.107,.025);
 ell(head,'catchlight',ivory,s*.198,.222,.62,.024,.032,.012,0,0,little);
 ell(head,'catchlight tiny',ivory,s*.246,.135,.62,.012,.016,.009,0,0,little);
 tuft(head,'expressive brow',shadow,[[s*.06,.39,.46],[s*.20,.45,.472],[s*.35,.43,.415],[s*.43,.35,.33]],.07);
 ell(head,'cheek',bright,s*.32,-.105,.47,.19,.135,.11);
}
// swept asymmetric mint crest
for(const [j,m] of [blue,teal,tealDark,blue].entries()){
 const x=-.34+j*.20;
 tuft(head,'swept crest '+j,m,[[x,.42,.31],[x-.03,.69,.25],[x+.10,.85,.02],[x+.28,.72,-.17]],.18-(j===3?.018:0));
}
ell(head,'nose',nose,0,-.047,.595,.087,.064,.061);ell(head,'nose glint',white,-.021,-.025,.645,.022,.014,.008,0,0,little);
line(head,'friendly smile',shadow,[[-.27,-.17,.528],[-.15,-.22,.566],[0,-.24,.581],[.15,-.22,.566],[.27,-.17,.528]],.018);
// Arms positioned from shoulder, with rounded mittens and cuff seams.
function arm(s,raised){const group=new THREE.Group();group.name=s===-1?'ThrowingArm':'RestingArm';group.position.set(s*.37,1.83,.015); root.add(group);const a=[0,0,0],b=raised?[s*.40,-.12,.08]:[s*.33,-.21,.02],c=raised?[s*.46,.25,.22]:[s*.54,-.37,.13];link(group,'sleeve upper',blue,a,b,.125,.155);ell(group,'puffer shoulder',navy,0,0,0,.16,.17,.16);ell(group,'elbow',blue,...b,.15,.15,.15);link(group,'sleeve lower',blue,b,c,.13,.125);ell(group,'wrist cuff',navy,c[0],c[1],c[2],.14,.145,.14);ell(group,'glove',teal,c[0]+s*.08,c[1]+(raised?.13:-.09),c[2]+.025,.16,.18,.13,raised?s*.25:s*.7);for(let j=0;j<3;j++)ell(group,'glove fingers',shadow,c[0]+s*(.12+j*.045),c[1]+(raised?.20-j*.025:-.16-j*.01),c[2]+.10,.047,.075,.046,s*.30,0,little);ell(group,'glove thumb',blue,c[0]-s*.05,c[1]+(raised?.12:-.095),c[2]+.13,.068,.095,.06,s*.5,0,little);return group;}
const throwing=arm(-1,true),resting=arm(1,false);
const ball=new THREE.Group();ball.name='Snowball';root.add(ball);ell(ball,'Snowball core',snow,0,0,0,.225,.225,.225);for(let i=0;i<26;i++){let y=1-2*(i+.5)/26,theta=i*2.39996323,r=Math.sqrt(1-y*y);const x=r*Math.cos(theta),z=r*Math.sin(theta);ell(ball,'snow texture',i%5===0?ice:snow,x*.207,y*.207,z*.207,.033,.027,.032,0,0,little);}
const ground=new THREE.Group();model.add(ground);ell(ground,'snow island',ice,0,.055,.02,.98,.055,.52);ell(ground,'snow dust',snow,-.025,.085,.04,.87,.055,.44);for(let i=0;i<13;i++){const a=i*2.39996;ell(ground,'snow edge',i%4===0?ice:snow,Math.cos(a)*(.72+.09*Math.sin(i)),.065,Math.sin(a)*.39,.22,.04,.14,0,0,little);}
function ease(t){return t*t*(3-2*t)}
function pose(time){const t=Math.max(0,Math.min(1.60,time));let wind=ease(Math.min(1,t/.45)),throwT=ease(Math.max(0,Math.min(1,(t-.45)/.40))),flight=Math.max(0,Math.min(1,(t-.72)/.75));root.rotation.y=Math.sin(wind*Math.PI)*.10-throwT*.10;root.rotation.z=-.04*wind+.08*throwT;root.position.y=.035*Math.sin(t*4);head.rotation.z=.055*Math.sin(t*3);head.rotation.y=-.05*Math.sin(t*4);throwing.rotation.z=.30*wind-.90*throwT;throwing.rotation.x=-.08*wind+.33*throwT;resting.rotation.z=.11*Math.sin(t*4);root.updateMatrixWorld(true);
 if(flight===0){const p=throwing.localToWorld(new THREE.Vector3(-.54,.51,.24));root.worldToLocal(p);ball.position.copy(p);ball.scale.setScalar(1);}
 else {const q=Math.pow(flight,1.6);const from=throwing.localToWorld(new THREE.Vector3(-.54,.51,.24));const toward=camera.position.clone().lerp(new THREE.Vector3(0,1.77,0),.46);const position=from.lerp(toward,q);position.y+=.14*Math.sin(flight*Math.PI);root.worldToLocal(position);ball.position.copy(position);ball.scale.setScalar(1+q*7.2)}
 renderer.render(scene,camera);}
window.renderFrame=pose;
window.exportModel=async()=>{const times=[], nodes=[root,head,throwing,resting,ball],data=nodes.map(()=>({position:[],quaternion:[],scale:[]}));for(let i=0;i<=48;i++){const t=i/30;times.push(t);pose(t);nodes.forEach((n,j)=>{data[j].position.push(...n.position.toArray());data[j].quaternion.push(...n.quaternion.toArray());data[j].scale.push(...n.scale.toArray())})}const tracks=[];nodes.forEach((n,j)=>{tracks.push(new THREE.VectorKeyframeTrack(n.name+'.position',times,data[j].position));tracks.push(new THREE.QuaternionKeyframeTrack(n.name+'.quaternion',times,data[j].quaternion));tracks.push(new THREE.VectorKeyframeTrack(n.name+'.scale',times,data[j].scale))});const animation=new THREE.AnimationClip('RIWI snow throw',1.6,tracks);pose(0);const exportData=await new GLTFExporter().parseAsync(model,{binary:true,onlyVisible:true,animations:[animation]});return Array.from(new Uint8Array(exportData));};
pose(0);window.modelReady=true;
