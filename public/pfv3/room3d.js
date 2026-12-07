// PocketForge v3 design lab only. Real WebGL scene, shared with the 2D editor.
// The production engine is not imported. Replace the CDN dependency with the
// existing bundled Three.js when integrating the lab into the main editor.
let threePromise;
function loadThree() {
  return threePromise ??= import('https://cdn.jsdelivr.net/npm/three@0.185.1/build/three.module.js');
}
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
export async function mountRoom3D(host, options) {
  const T = await loadThree();
  if (!host.isConnected) return () => {};
  const {room, metric, objects, selection, pose, onPick, onMove, onDone, heightOf} = options;
  const renderer = new T.WebGLRenderer({antialias:true, alpha:false, powerPreference:'low-power'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
  renderer.setClearColor(0x182631);
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-label','3D room. Drag an object to move it; drag empty space to orbit.');
  canvas.style.cssText='width:100%;height:100%;display:block;touch-action:none';
  host.replaceChildren(canvas);
  const scene = new T.Scene();
  // Normalize render coordinates for tiny or very large metric rooms.
  // Stored dimensions remain in metres; the renderer never changes them.
  const k=20/Math.max(metric.w,metric.d), w=metric.w*k, d=metric.d*k;
  const groundY=(Number(metric.groundM)||0)*k;
  const camera = new T.PerspectiveCamera(48,1,.025,400);
  scene.add(new T.HemisphereLight(0xe0f0ff,0x63705a,2.0));
  const sun=new T.DirectionalLight(0xfff3d9,2.3);
  sun.position.set(-10,18,8);scene.add(sun);
  const mesh=(geo,color)=>new T.Mesh(geo,new T.MeshStandardMaterial({color,roughness:.85}));
  const floor=mesh(new T.PlaneGeometry(w,d),0x507b53);
  floor.rotation.x=-Math.PI/2;floor.position.y=groundY;scene.add(floor);
  const gridPoints=[];
  // Keep at most 20 divisions per axis to avoid mobile rendering overhead.
  const raw=Math.max(metric.w,metric.d)/20;
  const power=10**Math.floor(Math.log10(raw));
  const step=[1,2,5,10].map(n=>n*power).find(n=>n>=raw)||10*power;
  const gridStep=step*k;
  for(let x=0;x<=w+1e-7;x+=gridStep)gridPoints.push(x-w/2,.008,-d/2,x-w/2,.008,d/2);
  for(let z=0;z<=d+1e-7;z+=gridStep)gridPoints.push(-w/2,.008,z-d/2,w/2,.008,z-d/2);
  const gridGeo=new T.BufferGeometry();
  gridGeo.setAttribute('position',new T.Float32BufferAttribute(gridPoints,3));
  const grid=new T.LineSegments(gridGeo,new T.LineBasicMaterial({color:0xa4c0a1,transparent:true,opacity:.55}));grid.position.y=groundY;scene.add(grid);
  const boundary=new T.BufferGeometry().setFromPoints([
    new T.Vector3(-w/2,.018,-d/2),new T.Vector3(w/2,.018,-d/2),
    new T.Vector3(w/2,.018,d/2),new T.Vector3(-w/2,.018,d/2)]);
  const edge=new T.LineLoop(boundary,new T.LineBasicMaterial({color:0xb7d6bf}));edge.position.y=groundY;scene.add(edge);
  if(metric.walls){
    const h=metric.wallHeight*k, thick=Math.min(w,d)*.012;
    const back=mesh(new T.BoxGeometry(w,h,thick),0x83939f);
    back.position.set(0,groundY+h/2,-d/2);scene.add(back);
    const left=mesh(new T.BoxGeometry(thick,h,d),0x91a4ad);
    left.position.set(-w/2,groundY+h/2,0);scene.add(left);
  }
  const groups=new Map();
  function figure(o){
    const g=new T.Group();
    if(o.id==='player'||o.icon==='🧑‍🚀'){
      const torso=mesh(new T.CapsuleGeometry(.19,.29,4,8),0x4c92d3);torso.position.y=.43;g.add(torso);
      const head=mesh(new T.SphereGeometry(.15,12,8),0xe8c19c);head.position.y=.85;g.add(head);
      for(const x of [-.11,.11]){const leg=mesh(new T.BoxGeometry(.14,.26,.17),0x24465e);leg.position.set(x,.13,0);g.add(leg)}
    }else if(o.id==='enemy'||o.icon==='👾'){
      const body=mesh(new T.SphereGeometry(.45,12,8),0xaa68d4);body.position.y=.47;g.add(body);
      for(const x of [-.15,.15]){const eye=mesh(new T.SphereGeometry(.08,8,6),0xffffff);eye.position.set(x,.60,.39);g.add(eye)}
    }else if(o.icon==='🌳'){
      const trunk=mesh(new T.CylinderGeometry(.07,.1,.55,8),0x785039);trunk.position.y=.275;g.add(trunk);
      const crown=mesh(new T.ConeGeometry(.32,.7,10),0x318b4d);crown.position.y=.65;g.add(crown);
    }else if(o.icon==='🪙'){
      const coin=mesh(new T.CylinderGeometry(.4,.4,.12,16),0xe5b742);coin.rotation.x=Math.PI/2;coin.position.y=.45;g.add(coin);
    }else{
      const box=mesh(new T.BoxGeometry(.8,1,.8),o.id==='block'||o.icon==='🧱'?0xad6549:0x8cb9e8);box.position.y=.5;g.add(box);
    }
    return g;
  }
  function place(g,p){
    g.position.set((p.x/100-.5)*w,0,(p.y/100-.5)*d);
    g.rotation.y=-p.angle*Math.PI/180;
    g.scale.setScalar(1);
    g.updateMatrixWorld(true);
    const bounds=new T.Box3().setFromObject(g,true);
    const height=bounds.max.y-bounds.min.y;
    g.scale.setScalar(heightOf(p)*p.scale*k/Math.max(height,1e-8));
    g.updateMatrixWorld(true);
    const scaledBounds=new T.Box3().setFromObject(g,true);
    g.position.y=(p.elevationM||0)*k-scaledBounds.min.y;
    g.updateMatrixWorld(true);
  }
  for(const p of room.pieces){
    const o=objects.find(x=>x.id===p.object);if(!o)continue;
    const g=figure(o);g.userData.piece=p;place(g,p);groups.set(p.id,g);scene.add(g);
  }
  const marker=new T.BoxHelper(new T.Object3D(),0x87d6ff);marker.visible=false;scene.add(marker);
  let picked=selection, disposed=false;
  function highlight(){const g=groups.get(picked);marker.visible=!!g;if(g)marker.setFromObject(g)}
  function draw(){
    if(disposed)return;
    const dist=pose.distance;
    camera.position.set(Math.sin(pose.yaw)*Math.cos(pose.pitch)*dist,groundY+Math.sin(pose.pitch)*dist,Math.cos(pose.yaw)*Math.cos(pose.pitch)*dist);
    camera.lookAt(0,groundY,0);highlight();renderer.render(scene,camera);
  }
  function resize(){
    if(disposed)return;
    const width=Math.max(1,host.clientWidth),height=Math.max(1,host.clientHeight);
    renderer.setSize(width,height,false);camera.aspect=width/height;camera.updateProjectionMatrix();draw();
  }
  const ro=new ResizeObserver(resize);ro.observe(host);resize();
  const ray=new T.Raycaster(), cursor=new T.Vector2(), hit=new T.Vector3();
  function setRay(e){const b=canvas.getBoundingClientRect();cursor.set((e.clientX-b.left)/b.width*2-1,1-(e.clientY-b.top)/b.height*2);ray.setFromCamera(cursor,camera)}
  function pointAt(e,y){setRay(e);return ray.ray.intersectPlane(new T.Plane(new T.Vector3(0,1,0),-y),hit)}
  let drag=null, pinch=null, dirty=false, changedSelection=false;
  const pointers=new Map();
  const gap=()=>{const p=[...pointers.values()];return Math.hypot(p[0].x-p[1].x,p[0].y-p[1].y)};
  function down(e){
    if(e.button!==0&&e.pointerType==='mouse')return;
    e.preventDefault();canvas.setPointerCapture(e.pointerId);pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pointers.size===2){pinch={gap:Math.max(1,gap()),distance:pose.distance};drag=null;return}
    if(pointers.size>2||pinch)return;
    setRay(e);
    const first=ray.intersectObjects([...groups.values()],true)[0];
    let g=first?.object;
    while(g&&!g.userData.piece)g=g.parent;
    if(g?.userData.piece){
      const p=g.userData.piece;picked=p.id;onPick(p.id);changedSelection=true;
      const y=(p.elevationM||0)*k, pt=pointAt(e,y);
      drag={id:e.pointerId,kind:'piece',p,g,y,dx:pt?g.position.x-pt.x:0,dz:pt?g.position.z-pt.z:0};
    }else drag={id:e.pointerId,kind:'orbit',x:e.clientX,y:e.clientY,yaw:pose.yaw,pitch:pose.pitch};
    draw();
  }
  function move(e){
    if(!pointers.has(e.pointerId))return;
    pointers.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(pinch&&pointers.size>=2){pose.distance=clamp(pinch.distance*pinch.gap/Math.max(1,gap()),3,100);draw();return}
    if(!drag||drag.id!==e.pointerId)return;
    if(drag.kind==='orbit'){
      pose.yaw=drag.yaw-(e.clientX-drag.x)*.009;
      pose.pitch=clamp(drag.pitch+(e.clientY-drag.y)*.007,.2,1.48);
    }else{
      const pt=pointAt(e,drag.y);
      if(pt){
        const x=clamp(((pt.x+drag.dx)/w+.5)*100,0,100),z=clamp(((pt.z+drag.dz)/d+.5)*100,0,100);
        if(Math.abs(x-drag.p.x)+Math.abs(z-drag.p.y)>.0001){onMove(drag.p.id,x,z);place(drag.g,drag.p);dirty=true}
      }
    }
    draw();
  }
  function up(e){
    pointers.delete(e.pointerId);
    if(pointers.size)return;
    drag=null;pinch=null;
    if(dirty||changedSelection){dirty=false;changedSelection=false;onDone()}
  }
  const wheel=e=>{e.preventDefault();zoom(e.deltaY>0?1.12:.89)};
  function zoom(factor){pose.distance=clamp(pose.distance*factor,3,100);draw()}
  function reset(){Object.assign(pose,{yaw:.72,pitch:.72,distance:34});draw()}
  canvas.addEventListener('pointerdown',down);canvas.addEventListener('pointermove',move);
  canvas.addEventListener('pointerup',up);canvas.addEventListener('pointercancel',up);canvas.addEventListener('lostpointercapture',up);
  canvas.addEventListener('wheel',wheel,{passive:false});
  const buttons=[['zoomIn3d',()=>zoom(.8)],['zoomOut3d',()=>zoom(1.25)],['reset3d',reset]];
  for(const [id,fn] of buttons)document.getElementById(id)?.addEventListener('click',fn);
  return ()=>{
    if(disposed)return;disposed=true;ro.disconnect();
    scene.traverse(o=>{o.geometry?.dispose();if(o.material){for(const m of Array.isArray(o.material)?o.material:[o.material])m.dispose()}});
    renderer.dispose();renderer.forceContextLoss();
    for(const [id,fn] of buttons)document.getElementById(id)?.removeEventListener('click',fn);
  };
}
