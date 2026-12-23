import * as THREE from '../vendor/three.module.min.js';
import { heldDish } from './menus.js';
import { mealProp } from './meal-prop.js';
import { avatarGender, loadAvatarTemplate, createSoftAnimeAvatar } from './avatar-v7.js';

function drawLabel(ctx, w, h, text, isBubble) {
  ctx.clearRect(0, 0, w, h);
  if (!text) return;

  ctx.font = isBubble ? 'bold 24px Sarabun, Tahoma, sans-serif' : 'bold 22px Sarabun, Tahoma, sans-serif';
  const metrics = ctx.measureText(text);
  const padX = 18;
  const boxW = Math.min(w - 12, Math.max(84, metrics.width + padX * 2));
  const boxH = isBubble ? 48 : 38;
  const bx = (w - boxW) / 2;
  const by = 8;

  ctx.fillStyle = 'rgba(56, 33, 18, 0.5)';
  ctx.fillRect(bx + 4, by + 4, boxW, boxH);

  ctx.fillStyle = isBubble ? '#fffdf3' : '#fbf2db';
  ctx.fillRect(bx, by, boxW, boxH);

  ctx.strokeStyle = '#4c2d17';
  ctx.lineWidth = 4;
  ctx.strokeRect(bx + 2, by + 2, boxW - 4, boxH - 4);

  if (isBubble) {
    ctx.fillStyle = '#fffdf3';
    ctx.beginPath();
    ctx.moveTo(w / 2 - 8, by + boxH - 2);
    ctx.lineTo(w / 2 + 8, by + boxH - 2);
    ctx.lineTo(w / 2, by + boxH + 10);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = '#4c2d17';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(w / 2 - 8, by + boxH);
    ctx.lineTo(w / 2, by + boxH + 10);
    ctx.lineTo(w / 2 + 8, by + boxH);
    ctx.stroke();
  }

  ctx.fillStyle = '#382112';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, w / 2, by + boxH / 2 + 1, boxW - 16);
}

function makeLabelSprite(text, isBubble = false) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = isBubble ? 80 : 56;
  const ctx = canvas.getContext('2d');
  drawLabel(ctx, canvas.width, canvas.height, text, isBubble);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false }));
  sp.scale.set(isBubble ? 2.8 : 2.3, isBubble ? 0.88 : 0.52, 1);
  sp.visible = !!text;
  return { sprite: sp, canvas, ctx, tex, text };
}

// Cute, expressive, smooth stylized character that harmonizes with the realistic bright world
export class PixelCharacter {
  constructor({ name = 'เด็กเมืองโอ่ง', shirt = '#f6f1e3', isSelf = false, gender = 'male' } = {}) {
    this.group = new THREE.Group();
    this.isSelf = isSelf;
    this.walkPhase = 0;
    this.bikeMode = false;
    this.passengerMode = false;
    this.seatedMode = false;
    this.heldItem = '';
    this.bubbleTimer = 0;
    this.lifePose={urge:0,action:null,progress:0};
    this.softPose={};
    this.heldOwnedGeometry=new Set();this.heldOwnedMaterials=new Set();

    // Soft ground shadow
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.48, 16),
      new THREE.MeshBasicMaterial({ color: 0x2b2016, transparent: true, opacity: 0.24 })
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = 0.05;
    this.group.add(shadow);

    this.rig = new THREE.Group();
    this.group.add(this.rig);

    const skinMat = new THREE.MeshStandardMaterial({ color: 0xffdfc2, roughness: 0.65 });
    const hairMat = new THREE.MeshStandardMaterial({ color: 0x34241c, roughness: 0.72 });
    this.shirtMat = new THREE.MeshStandardMaterial({ color: shirt, roughness: 0.7 });
    const collarMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.65 });
    const shortsMat = new THREE.MeshStandardMaterial({ color: 0x3b5275, roughness: 0.75 });
    const shoeMat = new THREE.MeshStandardMaterial({ color: 0xfbf8f0, roughness: 0.6 });
    const bagMat = new THREE.MeshStandardMaterial({ color: 0xd98a42, roughness: 0.7 });

    // Smooth rounded torso + white collar + cute mini backpack
    const torso = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.28, 0.58, 14), this.shirtMat);
    torso.position.y = 0.86;
    torso.castShadow = true;
    this.rig.add(torso);

    const collar = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.045, 8, 14), collarMat);
    collar.rotation.x = Math.PI / 2;
    collar.position.y = 1.13;
    this.rig.add(collar);

    const backpack = new THREE.Mesh(new THREE.BoxGeometry(0.34, 0.38, 0.18), bagMat);
    backpack.position.set(0, 0.88, -0.25);
    backpack.castShadow = true;
    this.rig.add(backpack);

    // Cute rounded head
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.34, 18, 14), skinMat);
    head.scale.set(1.03, 0.98, 0.98);
    head.position.y = 1.48;
    head.castShadow = true;
    this.rig.add(head);

    // Sculpted soft hair dome + cute bangs + side locks
    const hairCrown = new THREE.Mesh(
      new THREE.SphereGeometry(0.365, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.6),
      hairMat
    );
    hairCrown.position.set(0, 1.51, -0.02);
    this.rig.add(hairCrown);

    const hairBack = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 12), hairMat);
    hairBack.scale.set(1.02, 0.95, 0.65);
    hairBack.position.set(0, 1.44, -0.16);
    this.rig.add(hairBack);

    // Cute front bangs tuft
    const bangs = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), hairMat);
    bangs.scale.set(1.35, 0.45, 0.55);
    bangs.position.set(0, 1.71, 0.22);
    this.rig.add(bangs);

    // Expressive big cute eyes with white sparkle catchlights + soft rosy blush
    const eyeMat = new THREE.MeshBasicMaterial({ color: 0x261710 });
    const shineMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
    const blushMat = new THREE.MeshBasicMaterial({ color: 0xf799a2, transparent: true, opacity: 0.75 });

    for (const ex of [-0.115, 0.115]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.052, 10, 10), eyeMat);
      eye.scale.set(0.9, 1.15, 0.5);
      eye.position.set(ex, 1.48, 0.315);
      this.rig.add(eye);

      const shine = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 8), shineMat);
      shine.position.set(ex + 0.018, 1.505, 0.34);
      this.rig.add(shine);

      const shine2 = new THREE.Mesh(new THREE.SphereGeometry(0.01, 6, 6), shineMat);
      shine2.position.set(ex - 0.014, 1.465, 0.342);
      this.rig.add(shine2);

      const brow = new THREE.Mesh(new THREE.TorusGeometry(0.048, 0.01, 5, 10, Math.PI * 0.8), hairMat);
      brow.position.set(ex, 1.565, 0.305);
      brow.rotation.z = ex < 0 ? 0.14 : -0.14;
      this.rig.add(brow);

      const ear = new THREE.Mesh(new THREE.SphereGeometry(0.068, 8, 8), skinMat);
      ear.scale.set(0.6, 1.0, 0.8);
      ear.position.set(ex < 0 ? -0.34 : 0.34, 1.47, 0.0);
      this.rig.add(ear);

      const sideLock = new THREE.Mesh(new THREE.SphereGeometry(0.095, 8, 8), hairMat);
      sideLock.scale.set(0.65, 1.45, 0.75);
      sideLock.position.set(ex < 0 ? -0.31 : 0.31, 1.46, 0.10);
      this.rig.add(sideLock);

      const blush = new THREE.Mesh(new THREE.CircleGeometry(0.058, 10), blushMat);
      blush.position.set(ex * 1.55, 1.39, 0.305);
      blush.rotation.y = ex < 0 ? -0.35 : 0.35;
      this.rig.add(blush);
    }

    const tinyNose = new THREE.Mesh(new THREE.SphereGeometry(0.024, 8, 6), skinMat);
    tinyNose.position.set(0, 1.435, 0.345);
    this.rig.add(tinyNose);

    // Tiny happy smile
    const smile = new THREE.Mesh(
      new THREE.TorusGeometry(0.04, 0.012, 6, 10, Math.PI),
      new THREE.MeshBasicMaterial({ color: 0x8a4538 })
    );
    smile.rotation.z = Math.PI;
    smile.position.set(0, 1.385, 0.33);
    this.rig.add(smile);

    // Smooth rounded arms
    const armGeo = new THREE.CylinderGeometry(0.075, 0.068, 0.46, 10);
    this.leftArm = new THREE.Group();
    this.leftArm.position.set(-0.31, 1.06, 0);
    const lArmMesh = new THREE.Mesh(armGeo, skinMat);
    lArmMesh.position.y = -0.2;
    lArmMesh.castShadow = true;
    this.leftArm.add(lArmMesh);
    this.rig.add(this.leftArm);

    this.rightArm = new THREE.Group();
    this.rightArm.position.set(0.31, 1.06, 0);
    const rArmMesh = new THREE.Mesh(armGeo, skinMat);
    rArmMesh.position.y = -0.2;
    rArmMesh.castShadow = true;
    this.rightArm.add(rArmMesh);
    this.heldGroup = new THREE.Group();
    this.heldGroup.position.set(0, -0.44, 0.14);
    this.rightArm.add(this.heldGroup);
    this.mealGroup = new THREE.Group();
    this.group.add(this.mealGroup);
    this.mealGroup.visible = false;
    this.utensil = new THREE.Mesh(new THREE.BoxGeometry(.018,.10,.025), new THREE.MeshStandardMaterial({color:0xa9a3a0,roughness:.3,metalness:.5}));
    this.utensil.position.set(0,-.46,.12); this.utensil.rotation.z=.24; this.utensil.visible=false;
    this.rightArm.add(this.utensil);
    this.dining = null;
    this.rig.add(this.rightArm);

    // Smooth legs + shoes
    const makeLeg = (lx) => {
      const leg = new THREE.Group();
      leg.position.set(lx, 0.56, 0);
      const shortMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.095, 0.32, 10), shortsMat);
      shortMesh.position.y = -0.16;
      const calfMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.07, 0.22, 10), skinMat);
      calfMesh.position.y = -0.38;
      const shoeMesh = new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.12, 0.27), shoeMat);
      shoeMesh.position.set(0, -0.5, 0.05);
      leg.add(shortMesh, calfMesh, shoeMesh);
      return leg;
    };
    this.leftLeg = makeLeg(-0.12);
    this.rightLeg = makeLeg(0.12);
    this.rig.add(this.leftLeg, this.rightLeg);

    // Detailed Tandem Bicycle (with rear passenger rack!)
    this.bikeGroup = this._buildBicycle();
    this.bikeGroup.visible = false;
    this.group.add(this.bikeGroup);

    // Nickname plate & Speech/Emote bubble
    this.nameLabel = makeLabelSprite(name, false);
    this.nameLabel.sprite.position.set(0, 2.38, 0);
    this.group.add(this.nameLabel.sprite);

    this.bubbleLabel = makeLabelSprite('', true);
    this.bubbleLabel.sprite.position.set(0, 3.05, 0);
    this.group.add(this.bubbleLabel.sprite);
    this.ownedGeometry=new Set();this.ownedMaterials=new Set();
    this.group.traverse(o=>{if(o.geometry&&!o.isSprite)this.ownedGeometry.add(o.geometry);if(o.material)this.ownedMaterials.add(o.material);});
    this.legacyRigChildren=[...this.rig.children];
    this.legacyArmMeshes=[...this.leftArm.children,...this.rightArm.children].filter(o=>o!==this.heldGroup&&o!==this.utensil);
    this.softAvatar=null;this.appearanceShirt=shirt;this.avatarGeneration=0;this.disposed=false;
    this.setGender(gender);
  }
  setGender(gender) {
    gender=avatarGender(gender);
    if(this.avatarGender===gender)return;
    this.avatarGender=gender;const generation=++this.avatarGeneration;
    loadAvatarTemplate(gender).then(template=>{
      if(this.disposed||generation!==this.avatarGeneration)return;
      const visual=createSoftAnimeAvatar(template,gender);
      if(this.softAvatar){this.rightArm.add(this.heldGroup,this.utensil);this.softAvatar.dispose();}
      this.retireLegacyMeshes();
      this.softAvatar=visual;this.rig.add(visual.root);
      visual.setShirt(this.appearanceShirt);
      visual.handAnchor.add(this.heldGroup);visual.utensilAnchor.add(this.utensil);
      this.heldGroup.position.set(0,-.017,.04);this.utensil.position.set(.008,-.063,.014);
      this.nameLabel.sprite.position.y=1.99;this.nameLabel.sprite.scale.set(1.55,.36,1);this.bubbleLabel.sprite.position.y=2.54;this.bubbleLabel.sprite.scale.set(2.1,.66,1);
    }).catch(()=>{/* Keep the existing or legacy avatar if an asset fails to load. */});
  }
  retireLegacyMeshes() {
    if(!this.legacyRigChildren.length)return;
    const geometries=new Set(),materials=new Set();
    const retire=o=>{
      o.traverse(node=>{
        if(node.geometry&&this.ownedGeometry.delete(node.geometry))geometries.add(node.geometry);
        if(node.material&&this.ownedMaterials.delete(node.material))materials.add(node.material);
      });
      o.removeFromParent();
    };
    for(const o of this.legacyRigChildren){
      if(o===this.leftArm||o===this.rightArm)continue;
      if(o===this.leftLeg||o===this.rightLeg){for(const mesh of [...o.children])retire(mesh);}
      else retire(o);
    }
    for(const o of this.legacyArmMeshes)retire(o);
    for(const g of geometries)g.dispose();
    for(const m of materials)m.dispose();
    this.legacyRigChildren.length=0;this.legacyArmMeshes.length=0;
    this.shirtMat=null;
  }
  dispose() {
    if(this.disposed)return;
    this.disposed=true;this.avatarGeneration++;
    this.clearHeldProps();
    if(this.softAvatar){this.rightArm.add(this.heldGroup,this.utensil);this.softAvatar.dispose();this.softAvatar=null;}
    this.nameLabel.tex.dispose();this.bubbleLabel.tex.dispose();for(const g of this.ownedGeometry)g.dispose();for(const m of this.ownedMaterials)m.dispose();
    this.ownedGeometry.clear();this.ownedMaterials.clear();
  }
  avatarDetails() {
    return {gender:this.avatarGender,loadedGender:this.softAvatar?.gender??null,ready:!!this.softAvatar,triangles:this.softAvatar?.triangles??0,drawCalls:this.softAvatar?.drawCalls??0,pose:this.bikeMode?'bike':this.passengerMode?'passenger':this.seatedMode?'seated':this.lifePose?.action||'standing'};
  }

  _buildBicycle() {
    const bike = new THREE.Group();
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xe05248, roughness: 0.35, metalness: 0.25 });
    const chromeMat = new THREE.MeshStandardMaterial({ color: 0xdce2e8, roughness: 0.25, metalness: 0.65 });
    const tireMat = new THREE.MeshStandardMaterial({ color: 0x2c2927, roughness: 0.85 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x6b3e22, roughness: 0.7 });
    const basketMat = new THREE.MeshStandardMaterial({ color: 0xdba768, roughness: 0.8 });

    const makeWheel = (wz) => {
      const wg = new THREE.Group();
      wg.position.set(0, 0.34, wz);
      const tire = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.055, 8, 18), tireMat);
      tire.rotation.y = Math.PI / 2;
      const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.14, 8), chromeMat);
      hub.rotation.z = Math.PI / 2;
      const spoke1 = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.56, 0.02), chromeMat);
      const spoke2 = new THREE.Mesh(new THREE.BoxGeometry(0.02, 0.02, 0.56), chromeMat);
      wg.add(tire, hub, spoke1, spoke2);
      return wg;
    };

    this.frontWheel = makeWheel(0.72);
    this.backWheel = makeWheel(-0.68);
    bike.add(this.frontWheel, this.backWheel);

    // Main frame + fork + handlebars + basket
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 1.38, 8), frameMat);
    bar.rotation.x = Math.PI / 2;
    bar.position.set(0, 0.58, 0.02);
    bike.add(bar);

    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.74, 8), chromeMat);
    stem.position.set(0, 0.74, 0.62);
    stem.rotation.x = -0.18;
    bike.add(stem);

    const handlebar = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 0.68, 8), chromeMat);
    handlebar.rotation.z = Math.PI / 2;
    handlebar.position.set(0, 1.09, 0.54);
    bike.add(handlebar);

    const basket = new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.28, 0.3), basketMat);
    basket.position.set(0, 0.9, 0.78);
    bike.add(basket);

    // Driver saddle
    const saddle = new THREE.Mesh(new THREE.SphereGeometry(1,14,8), leatherMat);
    saddle.scale.set(.085,.032,.145);saddle.position.set(0,.785,-.07);
    bike.add(saddle);

    // Rear passenger rack & soft cushion (เบาะซ้อนท้าย!)
    const rack = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.06, 0.56), chromeMat);
    rack.position.set(0, 0.74, -0.68);
    bike.add(rack);

    const rearCushion = new THREE.Mesh(new THREE.BoxGeometry(0.28, 0.1, 0.44), leatherMat);
    rearCushion.position.set(0, 0.81, -0.68);
    bike.add(rearCushion);

    // Real visible axle/cranks follow the model's opposite foot targets.
    const axle = new THREE.Mesh(new THREE.CylinderGeometry(.024,.024,.34,8),chromeMat);
    axle.rotation.z=Math.PI/2;axle.position.set(0,.38,0);bike.add(axle);
    this.pedals=[];
    for(const side of [-1,1]){
      const crank=new THREE.Group();crank.position.set(side*.105,.38,0);
      const rod=new THREE.Mesh(new THREE.BoxGeometry(.026,.026,.105),chromeMat);rod.position.z=.0525;crank.add(rod);
      const pedal=new THREE.Mesh(new THREE.BoxGeometry(.105,.024,.09),tireMat);pedal.position.z=.105;crank.add(pedal);
      bike.add(crank);this.pedals.push({crank,pedal});
    }
    return bike;
  }

  // ชุดคุณตาคุณยาย: ผมสีดอกเลา แว่น หมวกสาน ผ้ากันเปื้อน ผ้าถุง
  dressElder(grandma, hairMat) {
    const mk = (geo, color, x, y, z) => {
      const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.85 }));
      m.position.set(x, y, z); m.castShadow = true; this.rig.add(m); return m;
    };
    this.rig.traverse((o) => { if (o.material?.color?.getHex() === 0x34241c) o.material.color.set(0xd8d4cc); });
    this.rig.children.filter((o) => o.geometry?.type === 'BoxGeometry' && o.position.z === -0.25).forEach((o) => { o.visible = false; });
    for (const x of [-0.115, 0.115]) mk(new THREE.TorusGeometry(0.075, 0.009, 6, 18), 0x6b5030, x, 1.5, 0.345);
    mk(new THREE.BoxGeometry(0.34, 0.42, 0.04), grandma ? 0xf2e3c6 : 0x58708c, 0, 0.8, 0.27);
    if (grandma) {
      mk(new THREE.SphereGeometry(0.14, 12, 10), 0xd8d4cc, 0, 1.82, -0.1);
      mk(new THREE.CylinderGeometry(0.27, 0.31, 0.42, 16), 0x7a3f55, 0, 0.42, 0);
    } else {
      mk(new THREE.ConeGeometry(0.55, 0.26, 24), 0xd9b56b, 0, 1.88, 0);
    }
  }

  setAppearance(name, shirt) {
    if (shirt&&shirt!==this.appearanceShirt) {this.shirtMat?.color.set(shirt);this.appearanceShirt=shirt;this.softAvatar?.setShirt(shirt);}
    if (name&&name!==this.nameLabel.text) {
      drawLabel(this.nameLabel.ctx, this.nameLabel.canvas.width, this.nameLabel.canvas.height, name, false);
      this.nameLabel.text=name;
      this.nameLabel.tex.needsUpdate = true;
      this.nameLabel.sprite.visible = true;
    }
  }

  setBike(enabled) {
    this.bikeMode = !!enabled;
    this.bikeGroup.visible = this.bikeMode;
    if (this.bikeMode) this.passengerMode = false;
  }

  setPassenger(enabled) {
    this.passengerMode = !!enabled;
    if (this.passengerMode) {
      this.bikeMode = false;
      this.bikeGroup.visible = false;
      if(this.seatedMode){this.seatedMode=false;this.updateDiningVisibility();}
    }
  }

  setSeated(enabled) {
    const next=!!enabled;
    if(next===this.seatedMode&&(!next||!this.bikeMode&&!this.passengerMode))return;
    this.seatedMode = next;
    this.updateDiningVisibility();
    if (this.seatedMode) {
      this.bikeMode = false;
      this.bikeGroup.visible = false;
      this.passengerMode = false;
    }
  }

  updateDiningVisibility() {
    const eating = this.seatedMode && !!heldDish(this.heldItem);
    this.mealGroup.visible = eating;
    this.heldGroup.visible = !eating;
    this.utensil.visible = eating;
  }

  setDiningTable(table) {
    this.dining = table || null;
  }

  clearHeldProps() {
    // Food props share a small geometry/material cache with the world. Only
    // dispose allocations owned by this specific avatar (bucket, jar, bag).
    this.mealGroup.clear();this.heldGroup.clear();
    for(const g of this.heldOwnedGeometry)g.dispose();
    for(const m of this.heldOwnedMaterials)m.dispose();
    this.heldOwnedGeometry.clear();this.heldOwnedMaterials.clear();
  }

  ownHeldProps(){
    this.heldGroup.traverse(o=>{
      if(o.geometry)this.heldOwnedGeometry.add(o.geometry);
      if(o.material)this.heldOwnedMaterials.add(o.material);
    });
  }

  setHeldItem(itemType) {
    const next = itemType || '';
    if (this.heldItem === next) return;
    this.heldItem = next;
    this.clearHeldProps();
    this.updateDiningVisibility();
    if (!next) return;
    if (next === 'fishbucket') {
      const tub = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.13, 0.22, 14), new THREE.MeshStandardMaterial({ color: 0x8fd3f0, transparent: true, opacity: 0.6 }));
      const fish = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), new THREE.MeshStandardMaterial({ color: 0xf08a3c }));
      fish.scale.set(2, 0.8, 0.8);
      tub.position.y = fish.position.y = -0.1;
      this.heldGroup.add(tub, fish);
      this.ownHeldProps();
      return;
    }
    const selectedFood = heldDish(next);
    if (selectedFood) {
      this.heldGroup.add(mealProp(selectedFood, true));
      this.mealGroup.add(mealProp(selectedFood, false));
      return;
    }

    if (next === 'jar') {
      // Cute glazed mini Ratchaburi dragon jar
      const jar = new THREE.Mesh(
        new THREE.SphereGeometry(0.11, 10, 8),
        new THREE.MeshStandardMaterial({ color: 0x9c4a21, roughness: 0.3, metalness: 0.15 })
      );
      jar.scale.set(1, 1.15, 1);
      const band = new THREE.Mesh(
        new THREE.TorusGeometry(0.105, 0.015, 6, 12),
        new THREE.MeshStandardMaterial({ color: 0xe6b44c, roughness: 0.35 })
      );
      band.rotation.x = Math.PI / 2;
      this.heldGroup.add(jar, band);
    } else {
      // Warm paper bag of Khanom Krok / fried banana / crispy rice cracker
      const bag = new THREE.Mesh(
        new THREE.BoxGeometry(0.16, 0.22, 0.1),
        new THREE.MeshLambertMaterial({ color: 0xd9a86c })
      );
      const top = new THREE.Mesh(
        new THREE.SphereGeometry(0.06, 8, 6),
        new THREE.MeshLambertMaterial({ color: 0xf2c252 })
      );
      top.position.y = 0.11;
      this.heldGroup.add(bag, top);
    }
    this.ownHeldProps();
  }

  showBubble(text, duration = 4.2) {
    if (!text) return;
    if(text!==this.bubbleLabel.text){
      drawLabel(this.bubbleLabel.ctx, this.bubbleLabel.canvas.width, this.bubbleLabel.canvas.height, text, true);
      this.bubbleLabel.text=text;
      this.bubbleLabel.tex.needsUpdate = true;
    }
    this.bubbleLabel.sprite.visible = true;
    this.bubbleTimer = duration;
  }

  // Normalized state supplied by the life controller; bathroom occlusion is owned by the scene.
  setLifePose({ urge = 0, action = null, progress = 0 } = {}) {
    const unit = n => Number.isFinite(n) ? THREE.MathUtils.clamp(n, 0, 1) : 0;
    this.lifePose.urge=unit(urge);this.lifePose.action=action;this.lifePose.progress=unit(progress);
  }

  applyLifePose(moving, elapsed) {
    const { urge = 0, action, progress = 0 } = this.lifePose || {};
    if (this.bikeMode || this.passengerMode) return;
    const phase = Math.sin(Math.PI * progress);
    const leanIn = Math.min(1, phase * 2.5);
    const left = this.leftArm.rotation, right = this.rightArm.rotation;
    const mix = (a, b, w) => THREE.MathUtils.lerp(a, b, w);
    if (action === 'eat' || action === 'drink') {
      const bite = action === 'eat' ? Math.pow(0.5 - 0.5 * Math.cos(progress * 4 * Math.PI), 2) : leanIn;
      right.x = mix(right.x, action === 'drink' ? -2.32 : -2.12, Math.max(0, bite));
      right.z = .32 * bite;
      this.rig.rotation.x += (action === 'drink' ? -.045 : .035) * bite;
      return;
    }
    if (this.seatedMode) return;
    if (action === 'wash') {
      left.x = mix(left.x, -1.12 + Math.sin(elapsed * 19) * .10, leanIn);
      right.x = mix(right.x, -1.15 - Math.sin(elapsed * 19) * .10, leanIn);
      left.z = -.47 * leanIn; right.z = .47 * leanIn;
    } else if (action === 'order' || action === 'ticket') {
      // Two hands: hold a small pad and write with short strokes.
      left.x = mix(left.x, -1.04, leanIn); left.z = -.38 * leanIn;
      right.x = mix(right.x, -.97 + Math.sin(elapsed * 17) * .12, leanIn); right.z = .41 * leanIn;
    } else if (action === 'cook' || action === 'grill') {
      left.x = mix(left.x, -.82, leanIn); left.z = -.16 * leanIn;
      right.x = mix(right.x, -1.28 + Math.sin(elapsed * 13) * .24, leanIn);
      right.z = .18 + Math.sin(elapsed * 8) * .17;
    } else if (action === 'serve' || action === 'clear' || action === 'bag' || action === 'pickup') {
      left.x = mix(left.x, -1.02, leanIn); right.x = mix(right.x, -1.05, leanIn);
      left.z = -.30 * leanIn; right.z = .30 * leanIn;
    } else if (action === 'scan' || action === 'cash' || action === 'change') {
      left.x = mix(left.x, -.68, leanIn); right.x = mix(right.x, -1.42 + Math.sin(elapsed * 11) * .10, leanIn);
      right.z = .32 * leanIn;
    } else if (action === 'sweep') {
      left.x = mix(left.x, -.92, leanIn); right.x = mix(right.x, -1.21, leanIn);
      left.z = -.35 + .24 * Math.sin(elapsed * 8); right.z = .35 + .24 * Math.sin(elapsed * 8);
    } else if (action === 'door' || action === 'flush' || action === 'work') {
      const reach = action === 'work' ? leanIn * (.78 + .22 * Math.sin(elapsed * 10)) : leanIn;
      right.x = mix(right.x, action === 'door' ? -1.68 : -1.31, reach);
      right.z = .16 * reach;
    } else if (action !== 'relief' && urge > .75) {
      const pressure = Math.min(1, (urge - .75) * 4);
      left.x = mix(left.x, -.85, pressure);
      left.z = -.53 * pressure;
      if (!this.heldItem) {
        right.x = mix(right.x, -.79, pressure);
        right.z = .44 * pressure;
      }
      this.leftLeg.rotation.x *= 1 - pressure * .64;
      this.rightLeg.rotation.x *= 1 - pressure * .64;
      this.rig.position.y = mix(this.rig.position.y, -.055 + (moving ? Math.abs(Math.sin(elapsed * 12)) * .033 : 0), pressure);
    }
  }

  animate(dt, moving, elapsed = 0, accel = 0) {
    // เอียงตัวตามการเลี้ยว และแกว่งของที่ถือ ด้วยสปริงแบบหน่วง
    const step = Math.min(dt, 0.033) || 0.016;
    const yaw = this.group.rotation.y;
    let turn = yaw - (this.lastYaw ?? yaw);
    turn = Math.atan2(Math.sin(turn), Math.cos(turn)) / step;
    this.lastYaw = yaw;
    const lean = moving ? THREE.MathUtils.clamp(turn * (this.bikeMode ? 0.07 : 0.025), -0.26, 0.26) : 0;
    this.leanV = (this.leanV || 0) + ((lean - this.rig.rotation.z) * 90 - (this.leanV || 0) * 13) * step;
    this.rig.rotation.z += this.leanV * step;
    // Forward/braking pitch inertia (spring-damped lean when accelerating or braking to a stop)
    const bite = this.mealGroup.visible ? Math.pow(Math.max(0, Math.cos(elapsed*1.9)),4) : 0;
    const targetPitch = this.seatedMode ? bite*.12 : THREE.MathUtils.clamp(accel * (this.bikeMode ? 0.018 : 0.012), -0.16, 0.16);
    this.pitchV = (this.pitchV || 0) + ((targetPitch - this.rig.rotation.x) * 72 - (this.pitchV || 0) * 11) * step;
    this.rig.rotation.x += this.pitchV * step;
    const push = (moving ? Math.sin(this.walkPhase) * 2.2 : 0) - accel * 0.45;
    this.swingV = (this.swingV || 0) + (push - (this.heldGroup.rotation.x) * 55 - (this.swingV || 0) * 4.5) * step;
    this.heldGroup.rotation.x += this.swingV * step;
    if(this.softAvatar)this.heldGroup.rotation.x=THREE.MathUtils.clamp(this.heldGroup.rotation.x,-.22,.22);
    if (this.seatedMode) {
      // Cozy seated dining pose on a roadside or riverside stool!
      this.rig.position.y = -0.13 + Math.sin(elapsed * 2.0) * 0.012;
      this.leftLeg.rotation.x = -1.25;
      this.rightLeg.rotation.x = -1.25;
      this.leftArm.rotation.x = -0.42;
      if (this.mealGroup.visible) {
        const table = this.dining;
        const rot = this.group.rotation.y;
        const dx = (table?.mealX ?? table?.x ?? (this.group.position.x+Math.sin(rot)*.63)) - this.group.position.x;
        const dz = (table?.mealZ ?? table?.z ?? (this.group.position.z+Math.cos(rot)*.63)) - this.group.position.z;
        this.mealGroup.position.set(Math.cos(rot)*dx-Math.sin(rot)*dz,
          (table?.mealY ?? .82)-this.group.position.y, Math.sin(rot)*dx+Math.cos(rot)*dz);
        this.rightArm.rotation.x = -0.83 - bite*.76;
      } else this.rightArm.rotation.x = -0.42;
    } else if (this.passengerMode) {
      // Cute seated tandem passenger pose on the rear rack!
      this.rig.position.y = 0.32 + (moving ? Math.sin(elapsed * 14) * 0.025 : 0);
      this.leftLeg.rotation.x = -1.15;
      this.rightLeg.rotation.x = -1.15;
      this.leftArm.rotation.x = -0.78;
      this.rightArm.rotation.x = -0.78;
    } else if (this.bikeMode) {
      this.rig.position.y = 0.28;
      this.leftArm.rotation.x = -0.88;
      this.rightArm.rotation.x = -0.88;
      if (moving) {
        this.walkPhase += dt * 13;
        const pedal = Math.sin(this.walkPhase) * 0.55;
        this.leftLeg.rotation.x = -0.65 + pedal;
        this.rightLeg.rotation.x = -0.65 - pedal;
        this.frontWheel.rotation.x += dt * 12;
        this.backWheel.rotation.x += dt * 12;
      } else {
        this.leftLeg.rotation.x = -0.4;
        this.rightLeg.rotation.x = -0.4;
      }
    } else if (moving) {
      this.walkPhase += dt * 10;
      const swing = Math.sin(this.walkPhase) * 0.62;
      this.leftLeg.rotation.x = swing;
      this.rightLeg.rotation.x = -swing;
      this.leftArm.rotation.x = -swing * 0.65;
      this.rightArm.rotation.x = this.heldItem ? -0.72 + Math.sin(this.walkPhase) * 0.06 : swing * 0.65;
      this.rig.position.y = Math.abs(Math.sin(this.walkPhase)) * 0.06;
    } else {
      // Gentle idle breathing
      this.leftLeg.rotation.x *= 0.82;
      this.rightLeg.rotation.x *= 0.82;
      this.leftArm.rotation.x *= 0.82;
      this.rightArm.rotation.x = this.heldItem ? -0.68 : this.rightArm.rotation.x * 0.82;
      this.rig.position.y = Math.sin(elapsed * 2.2) * 0.02;
    }

    this.leftArm.rotation.z = this.rightArm.rotation.z = 0;
    this.applyLifePose(moving, elapsed);
    if(this.bikeMode)for(let i=0;i<this.pedals.length;i++){
      const a=this.walkPhase+i*Math.PI;this.pedals[i].crank.rotation.x=-a;this.pedals[i].pedal.rotation.x=a;
    }
    if(this.softAvatar){
      const p=this.softPose;
      p.leftArm=this.leftArm.rotation;p.rightArm=this.rightArm.rotation;
      p.leftLeg=this.leftLeg.rotation;p.rightLeg=this.rightLeg.rotation;
      p.moving=moving;p.bike=this.bikeMode;p.passenger=this.passengerMode;p.seated=this.seatedMode;
      p.held=!!this.heldItem;p.eating=this.mealGroup.visible;p.action=this.lifePose.action;
      p.progress=this.lifePose.progress;p.phase=this.walkPhase;p.elapsed=elapsed;
      this.softAvatar.pose(p);
    }
    this.advanceBubble(dt);
  }

  // No renderable pose work while the remote is beyond the camera's maximum
  // range. Continue the animation phase and bubble lifetime for re-entry.
  advanceHidden(dt,moving){
    if(moving&&!this.seatedMode&&!this.passengerMode){
      this.walkPhase+=dt*(this.bikeMode?13:10);
      if(this.bikeMode){this.frontWheel.rotation.x+=dt*12;this.backWheel.rotation.x+=dt*12;}
    }
    this.lastYaw=this.group.rotation.y;
    this.advanceBubble(dt);
  }

  advanceBubble(dt){


    if (this.bubbleTimer > 0) {
      this.bubbleTimer -= dt;
      if (this.bubbleTimer <= 0) {
        this.bubbleLabel.sprite.visible = false;
      }
    }
  }
}
