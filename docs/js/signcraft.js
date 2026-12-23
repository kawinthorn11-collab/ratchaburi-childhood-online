import * as THREE from '../vendor/three.module.min.js';

const FONT_FACES = [
  '600 32px SignPridi', '400 32px SignSriracha',
  '700 32px SignBai', '700 32px SignCharm',
];
export async function preloadSignFonts(){
  if(typeof document==='undefined'||!document.fonts?.load)return [];
  return Promise.allSettled(FONT_FACES.map(font=>document.fonts.load(font,'ก๋วยเตี๋ยว ร้านกาแฟ ร่มไม้ ข้าวแกง')));
}
const STYLES={
  lacquer:{family:'SignCharm',weight:700,bg:'#8e3930',fg:'#f6dda4',trim:'#c39b54',roughness:.62,metal:.08,relief:.025},
  enamel:{family:'SignPridi',weight:600,bg:'#14504a',fg:'#fff1cf',trim:'#b6c4aa',roughness:.42,metal:.19,relief:.018},
  wood:{family:'SignSriracha',weight:400,bg:'#623f2b',fg:'#f4e2b9',trim:'#9c7650',roughness:.94,metal:0,relief:.021},
  painted:{family:'SignSriracha',weight:400,bg:'#f0dbab',fg:'#2b5f48',trim:'#537b58',roughness:.84,metal:0,relief:.007},
  lightbox:{family:'SignBai',weight:700,bg:'#efead2',fg:'#194d55',trim:'#425c54',roughness:.35,metal:.06,relief:.012},
  modern:{family:'SignBai',weight:700,bg:'#224c42',fg:'#fff1d6',trim:'#b39a54',roughness:.42,metal:.26,relief:.027},
};
export function signStyle(title='',override){
  if(override&&STYLES[override])return override;
  if(/ROBINSON|โรบินสัน|ร่มไม้|สะดวกซื้อ|ขายยา|ยา\b|ซ่อม|เครื่องเขียน|ช่าง/.test(title))return 'modern';
  if(/ตลาดเก่า|ก๋วยเตี๋ยว|บะหมี่|ข้าวแดง|ข้าวหมูแดง|เป็ด|ข้าวแกง/.test(title))return 'lacquer';
  if(/กาแฟ|โอเลี้ยง|ชาเย็น|ไม้|โอ่ง|ร้านบ้าน/.test(title))return 'wood';
  if(/ผลไม้|ขนม|กล้วย|มะม่วง|ป้า|ยาย/.test(title))return 'painted';
  if(/น้ำแข็ง|นม|น้ำเต้าหู้|เครื่องดื่มเย็น|ตัดผม/.test(title))return 'lightbox';
  return 'enamel';
}
function rgb(hex){const clean=String(hex||'').replace('#','');return /^[a-f0-9]{6}$/i.test(clean)?[parseInt(clean.slice(0,2),16),parseInt(clean.slice(2,4),16),parseInt(clean.slice(4,6),16)]:[92,71,52];}
const tone=(hex,amount)=>{
  const c=rgb(hex).map(v=>Math.round(Math.max(0,Math.min(255,amount>=0?v+(255-v)*amount:v*(1+amount)))));
  return 'rgb('+c.join(',')+')';
};
function rgba(hex,alpha){return 'rgba('+rgb(hex).join(',')+','+alpha+')';}
function hash(value){let h=2166136261;for(const a of String(value))h=Math.imul(h^a.codePointAt(0),16777619);return h>>>0;}
function random(seed){return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296;};}
function ctxFont(ctx,style,size){ctx.font=style.weight+' '+Math.round(size)+'px "'+style.family+'", Tahoma, sans-serif';}
function fit(ctx,title,maxWidth,maxSize,style){
  let size=Math.floor(maxSize);
  while(size>10){ctxFont(ctx,style,size);const metrics=ctx.measureText?.(title);if(!metrics||!(metrics.width>maxWidth))break;size-=2;}
  return size;
}
function fillRectGradient(ctx,bg,w,h,style){
  const gr=ctx.createLinearGradient(0,0,0,h);
  gr.addColorStop(0,tone(bg,.19));gr.addColorStop(.14,bg);gr.addColorStop(.55,bg);gr.addColorStop(1,tone(bg,-.17));
  ctx.fillStyle=gr;ctx.fillRect(0,0,w,h);
}
// Each panel uses the real font face and typographic fit rather than stretching glyphs.
// A matching height atlas makes lettering react to the game's directional light.
export function paintSignPanel(ctx,x,y,w,h,options={},heightCtx=null){
  const title=String(options.title??''), subtitle=String(options.subtitle??'');
  const name=signStyle(title,options.style),def=STYLES[name];
  const bg=options.bg&&name==='enamel'?options.bg:def.bg;
  const fg=options.fg&&name==='enamel'?options.fg:def.fg;
  const trim=def.trim;
  const rng=random(hash(title+'|'+name));
  const p=Math.max(2,h*.055),edge=Math.max(1,h*.025);
  ctx.save();ctx.translate(x,y);ctx.beginPath();ctx.rect(0,0,w,h);ctx.clip();
  fillRectGradient(ctx,bg,w,h,name);
  if(name==='wood'){
    for(let i=0;i<Math.max(12,Math.floor(h*.46));i++){
      const yy=rng()*h;ctx.strokeStyle=rgba('#291d14',.09+rng()*.12);ctx.lineWidth=.6+rng()*1.4;
      ctx.beginPath();ctx.moveTo(0,yy);ctx.bezierCurveTo(w*.27,yy+(rng()-.5)*9,w*.7,yy+(rng()-.5)*7,w,yy+(rng()-.5)*4);ctx.stroke();
    }
  }else if(name==='painted'||name==='lacquer'||name==='enamel'){
    for(let i=0;i<Math.min(800,Math.round(w*h/220));i++){
      const xx=rng()*w,yy=rng()*h;
      ctx.fillStyle=rng()<.48?'rgba(255,251,230,.05)':'rgba(43,34,24,.04)';
      ctx.fillRect(xx,yy,1+rng()*2.2,1+rng()*1.3);
    }
  }
  // Different frame treatments rather than identical double borders.
  ctx.fillStyle=tone(trim,-.34);ctx.fillRect(0,0,w,edge*1.8);ctx.fillRect(0,h-edge*2,w,edge*2);
  ctx.fillStyle=tone(trim,.36);ctx.fillRect(p,p,w-2*p,Math.max(1,edge*.67));
  ctx.fillStyle=trim;ctx.fillRect(p,h-p-edge/2,w-p*2,Math.max(1,edge*.7));
  if(name==='lacquer'||name==='modern'||name==='enamel'){
    ctx.strokeStyle=trim;ctx.lineWidth=Math.max(1,edge*.72);ctx.strokeRect(p,p,w-2*p,h-2*p);
  }
  if(name!=='lightbox'&&name!=='painted'){
    for(const xx of [p*2,w-p*2]){
      for(const yy of [p*1.75,h-p*1.75]){
        ctx.fillStyle=tone(trim,-.30);ctx.beginPath();ctx.arc(xx,yy,Math.max(1.2,h*.015),0,Math.PI*2);ctx.fill();
        ctx.fillStyle=tone(trim,.45);ctx.fillRect(xx-.75,yy-.8,1.5,1.5);
      }
    }
  }
  if(options.prominent&&(name==='lacquer'||name==='wood'||name==='enamel')){
    for(const xx of [w*.12,w*.88]){
      ctx.strokeStyle=trim;ctx.lineWidth=Math.max(1,h*.035);
      ctx.beginPath();ctx.moveTo(xx-h*.31,h*.50);ctx.lineTo(xx-h*.12,h*.50);ctx.moveTo(xx+h*.12,h*.50);ctx.lineTo(xx+h*.31,h*.50);ctx.stroke();
      ctx.fillStyle=trim;ctx.beginPath();ctx.moveTo(xx,h*.43);ctx.lineTo(xx+h*.10,h*.50);ctx.lineTo(xx,h*.57);ctx.lineTo(xx-h*.10,h*.50);ctx.closePath();ctx.fill();
    }
  }
  const subStyle=STYLES.modern;
  const maxTitle=subtitle?h*.48:h*(options.prominent?.78:.69);
  const size=fit(ctx,title,w-p*4.6,maxTitle,def);
  const titleY=subtitle?h*.39:h*.52;
  ctx.textAlign='center';ctx.textBaseline='middle';ctxFont(ctx,def,size);
  // Relief: dark cast shadow, warm bevel edge and front pigment (no neon-outline cliché).
  const depth=Math.max(1,Math.min(5,h*.024));
  ctx.lineJoin='round';
  if(name!=='painted'){
    for(let d=depth;d>=1;d--){
      ctx.fillStyle=rgba('#21180e',.58);ctx.fillText(title,w/2+d*.65,titleY+d);
    }
    ctx.strokeStyle=tone(fg,-.31);ctx.lineWidth=Math.max(.7,h*.009);ctx.strokeText(title,w/2,titleY);
    ctx.fillStyle=tone(fg,.26);ctx.fillText(title,w/2,titleY-depth*.34);
  }
  ctx.fillStyle=fg;ctx.fillText(title,w/2,titleY);
  let subSize=0;
  if(subtitle){
    subSize=fit(ctx,subtitle,w-p*5,h*.23,subStyle);ctxFont(ctx,subStyle,subSize);
    if(name==='lacquer'||name==='modern'){
      ctx.fillStyle=rgba(trim,.7);ctx.fillRect(w*.23,h*.67,w*.54,1.2);
    }
    ctx.fillStyle=name==='painted'||name==='lightbox'?tone(fg,.04):tone(fg,-.09);ctx.fillText(subtitle,w/2,h*.80);
  }
  ctx.restore();
  if(heightCtx){
    heightCtx.save();heightCtx.translate(x,y);heightCtx.beginPath();heightCtx.rect(0,0,w,h);heightCtx.clip();
    heightCtx.fillStyle='#565656';heightCtx.fillRect(0,0,w,h);
    heightCtx.strokeStyle='#adadad';heightCtx.lineWidth=Math.max(1,edge);heightCtx.strokeRect(p,p,w-p*2,h-p*2);
    heightCtx.textAlign='center';heightCtx.textBaseline='middle';
    ctxFont(heightCtx,def,size);heightCtx.fillStyle=name==='painted'?'#858585':'#d8d8d8';heightCtx.fillText(title,w/2,titleY);
    if(subtitle){ctxFont(heightCtx,subStyle,subSize);heightCtx.fillStyle='#a8a8a8';heightCtx.fillText(subtitle,w/2,h*.80);}
    heightCtx.restore();
  }
  return name;
}
export function signCanvas(w,h){
  const c=document.createElement('canvas');c.width=w;c.height=h;return c;
}
export function dimensionalSignMaterial(colorCanvas,heightCanvas,{style='enamel',side=THREE.DoubleSide}={}){
  const map=new THREE.CanvasTexture(colorCanvas);map.colorSpace=THREE.SRGBColorSpace;map.anisotropy=4;
  const bumpMap=heightCanvas?new THREE.CanvasTexture(heightCanvas):null;
  if(bumpMap)bumpMap.anisotropy=2;
  const d=STYLES[style]||STYLES.enamel;
  // Enough ambient emission to keep text legible at night, but accept world lights.
  return new THREE.MeshStandardMaterial({map,bumpMap,bumpScale:d.relief,side,roughness:d.roughness,metalness:d.metal,emissive:0xffffff,emissiveMap:map,emissiveIntensity:style==='lightbox'?.32:.19});
}
export function makeCraftSignMaterial(title,subtitle='',bg,fg,style,size=[768,192]){
  const [w,h]=size,color=signCanvas(w,h),height=signCanvas(w,h);
  const key=paintSignPanel(color.getContext('2d'),0,0,w,h,{title,subtitle,bg,fg,style},height.getContext('2d'));
  return dimensionalSignMaterial(color,height,{style:key});
}
