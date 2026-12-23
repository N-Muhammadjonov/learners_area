import {WebGLRenderer,Scene,PerspectiveCamera,Box3,Vector3,HemisphereLight,DirectionalLight,SRGBColorSpace} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'meshoptimizer';
import {MeshoptDecoder as FallbackDecoder} from './node_modules/meshoptimizer/meshopt_decoder_reference.js';
/** A bounded WebGL renderer for the explicit snow-free RIWI 3D turntable. */
export async function openMascot(surface,{signal,onLoss}){
 let renderer,scene,observer,disposed=false;
 const destroy=()=>{
  if(disposed)return;disposed=true;
  observer?.disconnect();
  signal?.removeEventListener('abort',destroy);
  scene?.traverse(node=>{
   node.geometry?.dispose();
   for(const material of [node.material].flat().filter(Boolean)){
    for(const value of Object.values(material))if(value?.isTexture)value.dispose();
    material.dispose();
   }
  });
  renderer?.dispose();renderer?.forceContextLoss();renderer?.domElement.remove();
 };
 signal?.addEventListener('abort',destroy,{once:true});
 try{
  if(signal?.aborted)throw new DOMException('Aborted','AbortError');
  // Do not request a megabyte model on a device without WebGL.
  renderer=new WebGLRenderer({alpha:true,antialias:true,powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio||1,1.5));
  renderer.outputColorSpace=SRGBColorSpace;
  renderer.domElement.setAttribute('aria-hidden','true');
  renderer.domElement.addEventListener('webglcontextlost',e=>{e.preventDefault();if(!disposed){destroy();onLoss?.();}},{once:true});
  let decoder=MeshoptDecoder;
  try{await decoder.ready;if(!decoder.supported)throw Error('decoder unavailable');}catch{decoder=FallbackDecoder;}
  if(disposed)throw new DOMException('Aborted','AbortError');
  const response=await fetch('/images/riwi/mascot-idle.glb',{signal,credentials:'same-origin'});
  if(!response.ok)throw Error('model unavailable');
  const data=await response.arrayBuffer();
  if(data.byteLength>1000000)throw Error('model exceeds budget');
  const loader=new GLTFLoader();loader.setMeshoptDecoder(decoder);
  const gltf=await loader.parseAsync(data,'/images/riwi/');
  scene=new Scene();scene.add(gltf.scene);
  if(disposed){
   disposed=false;destroy();throw new DOMException('Aborted','AbortError');
  }
  const box=new Box3().setFromObject(gltf.scene),center=box.getCenter(new Vector3()),height=box.getSize(new Vector3()).y;
  let triangles=0;gltf.scene.traverse(o=>{if(o.isMesh)triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;});
  if(!height||triangles<10000)throw Error('invalid model');
  const camera=new PerspectiveCamera(32,1,.01,100);
  scene.add(new HemisphereLight(0xffffff,0x475a78,2.1));
  const key=new DirectionalLight(0xffffff,2);key.position.set(3,4,4);scene.add(key);
  const fill=new DirectionalLight(0xbacbff,.85);fill.position.set(-4,2,-3);scene.add(fill);
  let angle=0;
  function draw(){
   if(disposed||signal?.aborted||!surface.isConnected)return;
   const width=Math.max(1,surface.clientWidth),h=Math.max(1,surface.clientHeight);
   if(renderer.domElement.style.width!==width+'px'||renderer.domElement.style.height!==h+'px'){
    camera.aspect=width/h;camera.updateProjectionMatrix();renderer.setSize(width,h,false);
    renderer.domElement.style.width=width+'px';renderer.domElement.style.height=h+'px';
   }
   const a=angle*Math.PI/180;
   camera.position.set(center.x+Math.sin(a)*height*2.3,center.y+height*.10,center.z+Math.cos(a)*height*2.3);
   camera.lookAt(center);renderer.render(scene,camera);
  }
  surface.append(renderer.domElement);
  if(globalThis.ResizeObserver){observer=new ResizeObserver(draw);observer.observe(surface);}
  draw();
  return {triangles,rotate(value){angle=Math.min(360,Math.max(0,Number(value)||0));draw();},dispose:destroy};
 }catch(error){destroy();throw error;}
}
