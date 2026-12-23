import * as THREE from '../vendor/three.module.min.js';

const SITE={x:-33.4,z:-138.5,halfX:6.7,halfZ:6.3};
const ID='rommai-minimart';
const SHOP_NAME='ร้านชุมชน ร่มไม้';
const LEVEL=.041;
const AX=-3.15, AZ=3.45;
const WORLD = (x,z) => ({x:SITE.x+x,z:SITE.z+z});
const CARD_COLS=8, CARD_ROWS=4;
const SKU = [
  ['cha-yen','ชาเย็นร่มไม้',25,'drinks','bottle',0xb56735,'ชาเย็น','CHAI YEN'],
  ['mali-milk','นมสดมะลิ',18,'drinks','carton',0xf1e6d1,'นมมะลิ','MALI MILK'],
  ['blue-soda','น้ำอัดลมบลูเลมอน',20,'drinks','can',0x55a3bc,'บลูเลมอน','BLUE SODA'],
  ['pond-water','น้ำดื่มใสใจ',9,'drinks','bottle',0x90c6cd,'ใสใจ','WATER'],
  ['lime-fizz','โซดามะนาว',16,'drinks','can',0x7da645,'มะนาว','LIME'],
  ['lotus-juice','น้ำส้มกลีบบัว',21,'drinks','carton',0xf29b54,'น้ำส้ม','ORANGE'],
  ['roselle','น้ำกระเจี๊ยบ',22,'drinks','bottle',0xb85e75,'กระเจี๊ยบ','ROSELLE'],
  ['coco','น้ำมะพร้าว',25,'drinks','carton',0x8ab17c,'มะพร้าว','COCO'],
  ['banana-chip','กล้วยกรอบ',19,'snacks','bag',0xedc55f,'กล้วยกรอบ','BANANA'],
  ['rice-crunch','ข้าวแต๋น',22,'snacks','bag',0xc28a63,'ข้าวแต๋น','RICE CRUNCH'],
  ['seaweed','สาหร่ายกรอบ',20,'snacks','bag',0x55896c,'สาหร่าย','SEAWEED'],
  ['sesame','งาตัด',15,'snacks','box',0xcf885c,'งาตัด','SESAME'],
  ['taro-puff','เผือกอบกรอบ',19,'snacks','bag',0xa187b4,'เผือกกรอบ','TARO'],
  ['peanut','ถั่วลิสงอบ',17,'snacks','can',0xd7825f,'ถั่วอบ','PEANUT'],
  ['wafer','เวเฟอร์โกโก้',12,'snacks','box',0xa97a63,'เวเฟอร์','WAFER'],
  ['butter','ขนมปังกรอบเนย',25,'snacks','bag',0xdac583,'ปังกรอบ','BUTTER'],
  ['tom-yum','บะหมี่ต้มยำ',17,'pantry','pot',0xcc6052,'ต้มยำ','TOM YUM'],
  ['mushroom','บะหมี่เห็ดหอม',17,'pantry','pot',0x7f9f75,'เห็ดหอม','NOODLES'],
  ['porridge','โจ๊กข้าวหอม',19,'pantry','pot',0xd7b674,'โจ๊ก','PORRIDGE'],
  ['rice-jasmine','ข้าวสารหอมมะลิ',38,'pantry','bag',0xe1cfa2,'ข้าวหอม','JASMINE'],
  ['fish-sauce','น้ำปลาใบชา',28,'pantry','bottle',0xa76a4f,'น้ำปลา','FISH SAUCE'],
  ['plum-sauce','น้ำจิ้มบ๊วย',26,'pantry','bottle',0xc7946e,'บ๊วย','PLUM'],
  ['sardine','ปลากระป๋องร่มไม้',23,'pantry','can',0xad7465,'ปลากระป๋อง','SARDINES'],
  ['bean','ถั่วขาวในซอส',28,'pantry','can',0x8c9fad,'ถั่วขาว','BEANS'],
  ['tissues','กระดาษทิชชูฟ้า',15,'home','box',0xa1c4d3,'ทิชชู','TISSUES'],
  ['soap','สบู่ใบมะกรูด',19,'home','box',0x7fa886,'สบู่มะกรูด','SOAP'],
  ['brush','แปรงสีฟัน',22,'home','box',0xada3ba,'แปรงสีฟัน','BRUSH'],
  ['mint','ยาสีฟันมิ้นต์',26,'home','box',0x73b1a7,'มิ้นต์','MINT'],
  ['tea','ชาใบหอม',32,'home','box',0xd8bb77,'ชาใบหอม','TEA'],
  ['detergent','ผงซักฟอกมะลิ',35,'home','bag',0xb39ec6,'ซักฟอก','LAUNDRY'],
  ['paper','สมุดปกแดง',18,'home','box',0xc68273,'สมุด','NOTEBOOK'],
  ['matches','ไม้ขีดก้านชา',8,'home','box',0xa58064,'ไม้ขีด','MATCHES'],
].map(([id,name,price,category,shape,color,thai,en])=>({id,name,price,category,shape,color,thai,en}));

const G={
  box:new THREE.BoxGeometry(1,1,1),
  cylinder:new THREE.CylinderGeometry(.48,.49,1,10),
  pot:new THREE.CylinderGeometry(.5,.39,1,10),
  bag:new THREE.CylinderGeometry(.70,.70,1,4,1,false,Math.PI/4),
  plane:new THREE.PlaneGeometry(1,1),
};
const LOW_COLORED=new THREE.MeshLambertMaterial({color:0xffffff});

function canvas(w,h){
  if(typeof document==='undefined')return null;
  const cv=document.createElement('canvas');cv.width=w;cv.height=h;
  return cv.getContext('2d')?cv:null;
}
function tex(cv){
  if(!cv)return null;
  const p=new THREE.CanvasTexture(cv);p.colorSpace=THREE.SRGBColorSpace;p.anisotropy=4;return p;
}
const cssHex=n=>'#'+n.toString(16).padStart(6,'0');
function createSigns(){
  const cv=canvas(1024,512); if(!cv)return null;
  const ctx=cv.getContext('2d');
  const signs=[
    ['ร้านสะดวกซื้อชุมชน','ร่มไม้', '#244e49'],
    ['ร่มไม้  ←','ร้านสะดวกซื้อชุมชน','#244e49'],
    ['คิดเงิน','CHECKOUT','#5f5349'],
    ['เครื่องดื่มเย็น','COLD DRINKS','#335b66'],
    ['ขนมและของกิน','SNACKS','#8a6452'],
    ['ของใช้ประจำวัน','EVERYDAY','#63566b'],
    ['ข้าวและเครื่องปรุง','PANTRY','#6a7351'],
    ['ยินดีต้อนรับ','WELCOME','#496d64'],
  ];
  for(let i=0;i<signs.length;i++){
    const [s,t,b]=signs[i],col=i%4,row=i>>2,x=col*256,y=row*256;
    ctx.fillStyle=b;ctx.fillRect(x,y,256,256);
    ctx.strokeStyle='#e0b96a';ctx.lineWidth=5;ctx.strokeRect(x+9,y+14,238,228);
    ctx.fillStyle='#f5e4b9';ctx.fillRect(x+32,y+139,192,2);
    ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillStyle='#fff2d5';ctx.font='bold 32px sans-serif';
    ctx.fillText(s,x+128,y+90,223);
    ctx.font='bold 30px sans-serif';ctx.fillText(t,x+128,y+177,222);
  }
  return tex(cv);
}
function createPackages(){
  const cv=canvas(1024,512);if(!cv)return null;
  const c=cv.getContext('2d');
  for(let i=0;i<SKU.length;i++){
    const s=SKU[i],x=(i%CARD_COLS)*128,y=Math.floor(i/CARD_COLS)*128;
    c.fillStyle=cssHex(s.color);c.fillRect(x,y,128,128);
    c.fillStyle='rgba(255,248,218,.72)';c.fillRect(x+8,y+7,112,114);
    c.fillStyle=cssHex(s.color);c.fillRect(x+14,y+12,100,15);c.fillRect(x+14,y+95,100,19);
    c.fillStyle='#344b45';c.beginPath();c.arc(x+64,y+47,13,0,Math.PI*2);c.fill();
    c.strokeStyle='#fbf0cd';c.lineWidth=1.8;c.beginPath();c.moveTo(x+58,y+49);c.quadraticCurveTo(x+55,y+35,x+69,y+45);c.quadraticCurveTo(x+70,y+54,x+58,y+49);c.stroke();
    c.font='bold 21px sans-serif';c.fillStyle='#293e3c';c.textAlign='center';c.textBaseline='middle';
    c.fillText(s.thai,x+64,y+81,104);
    c.font='bold 12px sans-serif';c.fillText(s.en,x+64,y+106,100);
    c.fillStyle='#f7e8c1';c.fillRect(x+33,y+18,62,2);
  }
  return tex(cv);
}
function packageMaterial(texture){
  const mat=new THREE.MeshLambertMaterial({color:0xffffff,map:texture});
  if(texture){
    mat.onBeforeCompile=(shader)=>{
      shader.vertexShader=shader.vertexShader
        .replace('#include <common>','#include <common>\nattribute vec2 packageTile;')
        .replace('#include <uv_vertex>','#include <uv_vertex>\n#ifdef USE_MAP\n vMapUv=(vMapUv*.94+.03+packageTile)/vec2(8.0,4.0);\n#endif');
    };
    mat.customProgramCacheKey=()=>`${ID}-package-tiles`;
  }
  return mat;
}
function storefrontSign(group){
  const cv=canvas(1024,128);
  if(!cv)return;
  const c=cv.getContext('2d');
  c.fillStyle='#234d45';c.fillRect(0,0,1024,128);
  c.strokeStyle='#e0b96a';c.lineWidth=5;c.strokeRect(12,10,1000,108);
  c.fillStyle='#c6dcaa';c.beginPath();c.ellipse(73,62,31,15,-.45,0,Math.PI*2);c.fill();
  c.fillStyle='#fff4d5';c.textBaseline='middle';c.font='bold 60px sans-serif';
  c.fillText('ร่มไม้',119,66,200);
  c.fillStyle='#d9c6a0';c.fillRect(347,30,3,68);
  c.fillStyle='#fff4d5';c.font='bold 41px sans-serif';c.fillText('ร้านสะดวกซื้อชุมชน',389,65,590);
  const sign=new THREE.Mesh(new THREE.PlaneGeometry(7.42,.93),new THREE.MeshBasicMaterial({map:tex(cv)}));
  sign.position.set(0,3.77,6.44);group.add(sign);
}
function signPlane(group,map,index,x,y,z,w,h,rotation=0){
  const g=new THREE.PlaneGeometry(w,h);
  const u=g.getAttribute('uv'), col=index%4,row=index>>2;
  for(let i=0;i<u.count;i++)u.setXY(i,(col+.024+u.getX(i)*.952)/4,(1-row+.024+u.getY(i)*.952)/2);
  const m=new THREE.Mesh(g,new THREE.MeshBasicMaterial({map,color:map?0xffffff:0xdfbd7d,side:THREE.DoubleSide}));
  m.position.set(x,y,z);m.rotation.y=rotation;group.add(m);return m;
}
function geometryBatch(group,name,geometry,rows,material=LOW_COLORED){
  if(!rows.length)return null;
  const mesh=new THREE.InstancedMesh(geometry,material,rows.length),o=new THREE.Object3D(),c=new THREE.Color();
  const matrices=[];
  mesh.name=name;
  for(const [i,a] of rows.entries()){
    o.position.set(a.x,a.y,a.z);o.rotation.set(0,a.ry??0,a.rz??0);o.scale.set(a.w,a.h,a.d);o.updateMatrix();
    mesh.setMatrixAt(i,o.matrix);
    if(a.color!==undefined)mesh.setColorAt(i,c.setHex(a.color));
    matrices.push(o.matrix.clone());
    if(a.product)a.product.pieces.push([mesh,i,matrices[i]]);
  }
  mesh.computeBoundingBox();mesh.computeBoundingSphere();
  mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
  group.add(mesh);return mesh;
}
function box(group,x,y,z,w,h,d,material){
  const mesh=new THREE.Mesh(G.box,material);
  mesh.position.set(x,y,z);mesh.scale.set(w,h,d);group.add(mesh);return mesh;
}
const tint=(color)=>new THREE.MeshLambertMaterial({color});
const rect=(x,z,w,d,kind='convenience')=>({minX:SITE.x+x-w/2,maxX:SITE.x+x+w/2,minZ:SITE.z+z-d/2,maxZ:SITE.z+z+d/2,kind});

function tasteScale(sku){
  switch(sku.shape){
    case 'bottle': return [.16,.36,.16];
    case 'can': return [.16,.24,.16];
    case 'carton': return [.21,.30,.17];
    case 'pot': return [.27,.20,.27];
    case 'bag': return [.28,.29,.15];
    default: return [.25,.29,.19];
  }
}

export function buildConvenienceV4(scene, world){
  const root=new THREE.Group();root.name='ร้านชุมชน ร่มไม้ · playable 1:1 convenience';root.position.set(SITE.x,0,SITE.z);scene.add(root);
  const front=new THREE.Group(),west=new THREE.Group(),east=new THREE.Group(),back=new THREE.Group();
  const roof=new THREE.Group(),shelfGroup=new THREE.Group(),merch=new THREE.Group(),floor=new THREE.Group(),shell=new THREE.Group();
  shelfGroup.name='Real shelf and chilled-display fixtures';merch.name='Individually selectable packaged stock';roof.name='Cutaway roof';
  root.add(front,west,east,back,roof,shelfGroup,merch,floor,shell);
  const cols = [], structure=[], tiles=[];
  // A tiled finished floor over the old base plane, and a separately scoped
  // apron flush with the adjacent walk (not coplanar with it).
  const tileTone=[0xe3dac3,0xe5dbca,0xded2bb,0xe8e0d0];
  for(let x=0;x<14;x++) for(let z=0;z<13;z++){
    tiles.push({x:-6.22+x*.95,y:.034,z:-5.83+z*.97,w:.944,h:.018,d:.964,color:tileTone[(x*23+z*37+x*z*3)%4]});
  }
  geometryBatch(floor,'Vinyl tiles and fine grout',G.box,tiles);
  const thresholdMaterial=tint(0x706b56),tileBase=tint(0xbeb59d),yard=tint(0xbab094);
  box(floor,0,.015,0,13.22,.02,12.39,tileBase);
  box(floor,0,.029,6.98,4.02,.026,1.68,yard);
  box(floor,0,.052,6.32,2.97,.03,.22,thresholdMaterial);
  const mat={plaster:tint(0xd3c3a6),trim:tint(0x45665c),ledge:tint(0x263d3d),ceiling:tint(0xe3dccb),roof:tint(0x6f7165),post:tint(0xb99b68)};
  const top=3.60,wallT=.20;
  box(west,-6.61,1.80,0,wallT,top,12.59,mat.plaster); cols.push(rect(-6.61,0,wallT,12.59));
  box(east,6.61,1.80,0,wallT,top,12.59,mat.plaster); cols.push(rect(6.61,0,wallT,12.59));
  box(back,0,1.80,-6.21,13.22,top,wallT,mat.plaster); cols.push(rect(0,-6.21,13.22,wallT));
  for(const side of [-1,1]){
    const mx=side*4.10;
    box(front,mx,.43,6.21,5.03,.86,.19,mat.plaster);
    box(front,mx,3.04,6.21,5.03,1.00,.19,mat.plaster);
    const glass=new THREE.MeshLambertMaterial({color:0xb6d0ca,opacity:.20,transparent:true,depthWrite:false});
    box(front,mx,1.69,6.215,4.84,1.76,.045,glass);
    box(front,mx,1.78,6.263,4.93,.08,.055,mat.trim);
    for(const k of [-2.47,-.82,.82,2.47]) box(front,mx+k,1.70,6.27,.075,1.90,.11,mat.trim);
    cols.push(rect(mx,6.21,5.03,.19));
  }
  box(front,0,3.09,6.24,3.19,1.03,.20,mat.plaster);
  for(const sx of [-1.54,1.54]){
    box(front,sx,1.29,6.28,.095,2.58,.14,mat.trim);
    box(front,sx,1.18,6.111,.053,2.19,.052,mat.post);
  }
  box(front,0,2.54,6.29,3.12,.11,.19,mat.trim);
  box(front,0,2.66,6.305,3.22,.12,.16,mat.ledge);
  box(front,0,3.44,6.322,13.41,.31,.21,mat.trim);
  box(front,0,3.28,6.445,13.41,.071,.092,mat.post);
  box(front,0,2.88,6.95,13.48,.10,1.46,mat.trim).rotation.x=-.09;
  box(front,0,2.83,7.64,13.48,.17,.11,mat.ledge);
  for(const sx of [-4.20,-2.18,2.18,4.20]) box(front,sx,2.73,6.92,.055,.14,1.03,mat.ledge);

  box(roof,0,3.66,0,13.59,.21,12.83,mat.ceiling);
  box(roof,0,3.94,-.03,13.70,.34,12.93,mat.roof);
  box(roof,0,4.15,6.28,13.70,.24,.28,mat.ledge);
  for(const edge of [-1,1]){
    box(roof,edge*6.58,3.9,0,.19,.38,12.73,mat.trim);
    box(roof,edge*6.66,4.11,0,.10,.09,12.82,mat.post);
  }
  box(roof,-4.7,4.29,-2.23,1.44,.44,.89,mat.trim);
  box(roof,3.89,4.26,-2.70,1.38,.39,.93,mat.trim);
  box(roof,4.14,4.48,-2.67,.36,.08,.30,mat.post);

  // Rear shelf, three two-sided gondolas and half-front service counter.
  // All collision is the exact ground-contact extent; shelves stop below the roof.
  const shelfParts=[],shelf=(x,y,z,w,h,d,color)=>shelfParts.push({x,y,z,w,h,d,color});
  const cTint={wood:0xaf9c76,edge:0x575d54,silver:0x78837d,cream:0xc8ba95,mint:0x738f7c};
  const displays=[];
  function gondola(x,z,length,category,baseIndex){
    const w=.94,d=length,h=1.78;
    cols.push(rect(x,z,w,d));
    shelf(x,.095,z,w,.14,d,cTint.edge);shelf(x,.92,z,.14,h-.13,d,cTint.mint);
    for(const ends of [-1,1]) shelf(x,.89,z+ends*(d*.5-.060),w,.22+h*.57,.107,cTint.wood);
    for(const level of [.24,.67,1.105,1.54]){
      shelf(x,level,z,w,.068,d,cTint.cream);
      for(const side of [-1,1]){
        const fx=x+side*(w*.5-.017);
        shelf(fx,level+.027,z,.034,.062,d-.04,cTint.edge);
        for(let k=0;k<10;k++) shelf(fx+side*.022,level+.024,z+(k-4.5)*(d-.42)/10,.016,.032,.22,0xebd9a7);
      }
    }
    displays.push({x,z,length,category,baseIndex,w});
  }
  gondola(-2.50,-1.82,4.44,'snacks',8);
  gondola(.22,-1.89,4.58,'pantry',16);
  gondola(2.94,-1.69,4.18,'home',24);

  // Positive-X cold cabinet: framed blue glass / track and detailed decorative
  // door rails at the rear of a visible, separately interactable drinks row.
  cols.push(rect(5.63,-1.41,1.65,7.28));
  shelf(5.83,1.28,-1.41,1.34,2.51,7.28,cTint.edge);
  shelf(5.40,1.34,-1.41,1.10,2.16,7.08,0x99b5b2);
  shelf(5.55,.14,-1.41,1.48,.26,7.37,cTint.edge);
  shelf(5.53,2.58,-1.41,1.58,.23,7.36,0x608d85);
  for(const y of [.39,.93,1.48,2.03]){
    shelf(5.22,y,-1.41,1.08,.064,7.10,0x9caea4);
    shelf(4.845,y+.038,-1.41,.052,.073,7.10,0xc1d4c0);
  }
  for(let i=0;i<5;i++){
    const z=-4.94+i*1.75;
    shelf(4.83,1.39,z,.064,2.13,.09,0x536861);
    if(i!==0) shelf(4.778,1.33,z-.14,.075,.48,.058,0x4f655d);
  }
  for(let q=0;q<9;q++) shelf(4.83,.27,-4.78+q*.79,.048,.046,.44,0x759b8e);
  const coldFront=tint(0xc5e3df);
  box(shelfGroup,4.89,2.427,-1.40,.075,.072,7.08,coldFront);
  const transparentDrinks = new THREE.MeshLambertMaterial({color:0xbce2e0,transparent:true,opacity:.11,depthWrite:false});
  for(let i=0;i<4;i++) box(shelfGroup,4.799,1.38,-4.065+i*1.75,.019,1.99,1.64,transparentDrinks);

  // Cashier counter faces east; its rear aisle is physically separate from stock.
  cols.push(rect(-4.34,3.45,1.10,2.29));
  shelf(-4.34,.50,3.45,1.10,.98,2.29,0x92765a);
  shelf(-4.34,1.041,3.45,1.16,.101,2.40,0xd4be91);
  shelf(-3.77,.50,3.45,.085,.711,1.92,cTint.mint);
  for(const side of [-1,1]) shelf(-4.34,.131,3.45+side*.98,1.13,.127,.18,cTint.edge);
  // Terminal, card-pad, scanner, receipt roll and under-counter storage.
  shelf(-4.33,1.09,3.90,.59,.093,.49,cTint.edge);
  shelf(-4.46,1.31,3.92,.16,.36,.20,cTint.edge);
  shelf(-4.53,1.49,3.92,.09,.28,.51,0x334b48);
  shelf(-4.474,1.50,3.92,.034,.203,.41,0x89b7ac);
  shelf(-4.06,1.11,3.05,.30,.074,.24,0x313d38);
  shelf(-3.92,1.13,3.04,.155,.057,.193,0x879681);
  shelf(-4.48,1.14,3.17,.22,.105,.26,0xf1e3c6);
  shelf(-4.91,.59,3.36,.054,.54,.78,cTint.cream);
  // Stock cartons kept behind the counter must act as independently pickable
  // merchandise too; the remainder of the stock room is a closed fixture.
  shelf(-5.69,1.06,-4.93,1.15,2.12,1.76,cTint.wood);
  shelf(-5.66,1.14,-4.027,1.09,1.77,.047,cTint.mint);
  cols.push(rect(-5.69,-4.93,1.15,1.76));
  for(const x of [-5.87,-5.38]) shelf(x,1.15,-3.99,.073,.09,.051,cTint.edge);
  cols.push(rect(-2.83,-5.60,4.79,.97));
  shelf(-2.83,.13,-5.60,4.79,.24,.97,cTint.edge);
  shelf(-2.83,.86,-5.92,4.79,1.54,.31,cTint.mint);
  for(const y of [.27,.75,1.22]) shelf(-2.83,y,-5.56,4.79,.080,.94,cTint.cream);
  for(const x of [-5.18,-.48]) shelf(x,.77,-5.61,.097,1.45,.92,cTint.edge);

  geometryBatch(shelfGroup,'Stock hardware, prices, terminal and shelving',G.box,shelfParts).receiveShadow=true;
  const signs=createSigns();
  storefrontSign(front);
  signPlane(front,signs,7,0,2.57,6.374,1.25,.38);
  signPlane(shell,signs,2,-4.39,2.14,3.94,1.19,.52,Math.PI/2);
  signPlane(shell,signs,3,4.80,2.59,-1.41,3.12,.34,-Math.PI/2);
  for(const [i,x,z] of [[4,-2.50,.47],[6,.22,.49],[5,2.94,.44]]) signPlane(shell,signs,i,x,1.92,z,.92,.38);

  // Local direction sign above the edge of the old main-road approach, not in
  // the east/west travel lane. The only ground footprint is the thin post.
  const dir=new THREE.Group();dir.name='ป้ายไป ร้านสะดวกซื้อชุมชน';dir.position.set(-16.35,0,-119.1);scene.add(dir);
  box(dir,0,1.29,0,.090,2.58,.090,mat.trim);
  box(dir,0,2.12,0,1.92,.52,.084,mat.ledge);
  // LOOK WEST ← from the northbound road; the board continues to read from its other side.
  signPlane(dir,signs,1,0,2.12,.052,1.88,.48);
  cols.push({minX:-16.43,maxX:-16.27,minZ:-119.18,maxZ:-119.02,kind:'store-direction'});

  const fixtures=[];
  for(const x of [-4.32,-.62,3.19]) for(const z of [-3.78,.34,4.03]){
    fixtures.push({x,y:3.475,z,w:1.44,h:.065,d:.22,color:0xb5b19d});
    fixtures.push({x,y:3.425,z,w:1.18,h:.040,d:.16,color:0xfaf2d6});
  }
  geometryBatch(shell,'Aligned warm tube diffusers',G.box,fixtures);
  const lights=[];
  for(const [x,z] of [[-3.52,3.11],[2.86,-2.36]]){
    const lamp=new THREE.PointLight(0xffedc9,12.5,8.90,2);
    lamp.position.set(x,3.30,z);lamp.castShadow=false; lamp.visible=false;shell.add(lamp);lights.push(lamp);
  }

  const products=[],bodyRows={box:[],cylinder:[],pot:[],bag:[]},caps=[],labels=[];
  const ids=new Map();
  function stock(skuIndex,x,shelfY,z,face,fixture){
    const sku=SKU[skuIndex], [w,h,d]=tasteScale(sku),id=`${ID}:${fixture}:${sku.id}:${products.length+1}`;
    const loc=WORLD(x,z), y=shelfY+h*.5+.027;
    const width=face%Math.PI===0?w:d,dep=face%Math.PI===0?d:w;
    const entry={id,sku:sku.id,name:sku.name,price:sku.price,category:sku.category,x:loc.x,y,z:loc.z,fixture,pieces:[],selected:false,
      bounds:{width:width+.012,height:h+.026,depth:dep+.012},front:{x:Math.sin(face),z:Math.cos(face)}};
    products.push(entry);ids.set(id,entry);
    const round=sku.shape==='bottle'||sku.shape==='can';
    const key=round?'cylinder':sku.shape==='carton'?'box':sku.shape;
    bodyRows[key].push({x,y,z,w:width,h:sku.shape==='bottle'?h*.82:h,d:dep,color:sku.color,ry:0,product:entry});
    if(sku.shape==='bottle'){
      caps.push({x,y:y+h*.48,z,w:w*.52,h:.065,d:d*.52,color:0xd3d9ba,product:entry});
    } else if(sku.shape==='can'||sku.shape==='pot') {
      caps.push({x,y:y+h*.494,z,w:width*.96,h:.025,d:dep*.96,color:sku.shape==='can'?0xb8c4bd:0xcdbb83,product:entry});
    }
    const dx=Math.sin(face),dz=Math.cos(face);
    labels.push({x:x+dx*(d*.5+.003),y:y-(sku.shape==='bottle'?.018:0),z:z+dz*(d*.5+.003),w:w*.81,h:h*.64,
      d:1,ry:face,index:skuIndex,product:entry});
  }
  for(const display of displays){
    const {x,z,baseIndex,w,length,category}=display;
    // Both sides are stocked. Distinct facings alternate visibly from either aisle.
    for(const side of [-1,1]) for(const [i,y] of [[0,.24],[1,.67],[2,1.105],[3,1.54]]) {
      for(let j=0;j<10;j++){
        const sku=baseIndex+((i*3+Math.floor(j/2)+(side===1?2:0))%8);
        stock(sku,x+side*(w*.31),y,z+(j-4.5)*(length-.42)/10,side*Math.PI/2,category);
      }
    }
  }
  for(const [i,y] of [[0,.39],[1,.93],[2,1.48],[3,2.03]]) for(let j=0;j<14;j++){
    stock((i*3+Math.floor(j/2))%8,5.17,y,-4.50+j*.47,-Math.PI/2,'refrigerated');
  }
  for(const [i,y] of [[0,.27],[1,.75],[2,1.22]]) for(let j=0;j<11;j++){
    stock((i===0?16:i===1?24:8)+Math.floor(j/2)%8,-4.92+j*.41,y,-5.34,0,'rear-stock');
  }

  for(const [kind,rows] of Object.entries(bodyRows)){
    const batch=geometryBatch(merch,`Purchase stock: ${kind}`,G[kind],rows);
    if(batch) rows.forEach((r,i)=>{r.product.mesh=batch;r.product.instanceId=i;});
  }
  geometryBatch(merch,'Metallized lids and bottle caps',G.cylinder,caps);
  const packageTexture=createPackages();
  const cardGeometry=G.plane.clone();
  if(packageTexture){
    const packageTiles=new Float32Array(labels.length*2);
    labels.forEach((r,i)=>{packageTiles[i*2]=r.index%CARD_COLS;packageTiles[i*2+1]=CARD_ROWS-1-Math.floor(r.index/CARD_COLS);});
    cardGeometry.setAttribute('packageTile',new THREE.InstancedBufferAttribute(packageTiles,2));
  }
  geometryBatch(merch,'Individual Thai package labels',cardGeometry,labels,packageMaterial(packageTexture));
  const collapsed=new THREE.Matrix4().makeScale(0,0,0);
  function markSelected(id,selected=true){
    const p=ids.get(id);if(!p)return false;
    p.selected=!!selected;
    for(const [mesh,index,source] of p.pieces){mesh.setMatrixAt(index,p.selected?collapsed:source);mesh.instanceMatrix.needsUpdate=true;}
    return true;
  }
  function productForHit(mesh,instanceId){
    if(!mesh||!Number.isInteger(instanceId))return null;
    return products.find(p=>!p.selected&&p.pieces.some(([m,i])=>m===mesh&&i===instanceId))||null;
  }
  function interiorContains(x,z){
    return Math.abs(x-SITE.x)<SITE.halfX-.04&&Math.abs(z-SITE.z)<SITE.halfZ-.04;
  }
  function contains(x,z){
    return interiorContains(x,z) || (Math.abs(x-SITE.x)<2.03&&z>=SITE.z+SITE.halfZ-.12&&z<=SITE.z+SITE.halfZ+1.82);
  }
  function canReach(player,product){
    const at=player?.position??player;
    const p=typeof product==='string'?ids.get(product):product;
    if(!at||!p||p.selected||!interiorContains(at.x,at.z))return false;
    const dx=at.x-p.x,dz=at.z-p.z;
    return Math.hypot(dx,dz)<1.82&&dx*p.front.x+dz*p.front.z>.055;
  }
  function update(_dt,cameraOrPosition,player){
    const eye=cameraOrPosition?.position??cameraOrPosition;
    const body=player?.position??player;
    const inside=!!body&&interiorContains(body.x,body.z);
    const watch=body??eye;
    const distance=watch?Math.hypot(watch.x-SITE.x,watch.z-SITE.z):Infinity;
    root.visible=distance<124;
    dir.visible=distance<121;
    merch.visible=distance<28;
    shelfGroup.visible=distance<45;
    roof.visible=!inside;
    const localEyeX=eye ? eye.x-SITE.x : 0, localEyeZ=eye ? eye.z-SITE.z : 0;
    front.visible=!inside||localEyeZ<SITE.halfZ-.11;
    west.visible=!inside||localEyeX>-SITE.halfX+.11;
    east.visible=!inside||localEyeX<SITE.halfX-.11;
    back.visible=!inside||localEyeZ>-SITE.halfZ+.11;
    for(const light of lights)light.visible=distance<25;
  }
  const checkout={...WORLD(AX,AZ),y:LEVEL,radius:1.72};
  const entrance={...WORLD(0,6.3),y:LEVEL,z:SITE.z+SITE.halfZ};
  const npcSpots=[{id:'rommai-cashier',...WORLD(-5.45,3.45),rotationY:Math.PI/2,kind:'vendor',role:'cashier',shopId:ID}];
  update(0,{x:0,z:0},null);
  return {root,id:ID,name:SHOP_NAME,colliders:cols,contains,interiorContains,products,markSelected,productForHit,checkout,
    entrance,npcSpots,update,canReach,footprint:rect(0,0,13.4,12.6)};
}
