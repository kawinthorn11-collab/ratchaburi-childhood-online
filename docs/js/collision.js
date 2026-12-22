// Flat, spatially indexed collision for the existing 2.5D movement rules.
// Obstacles are horizontal footprints: roofs/canopies above heads are not solid.
const CELL = 8;
const STEP = 0.18;
const key = (x,z) => `${x},${z}`;
const cell = n => Math.floor(n / CELL);
function overlapDepth(x,z,r,c) {
  const loX = c.minX-r, hiX = c.maxX+r;
  const loZ = c.minZ-r, hiZ = c.maxZ+r;
  if (x <= loX || x >= hiX || z <= loZ || z >= hiZ) return 0;
  return Math.min(x-loX,hiX-x,z-loZ,hiZ-z);
}
export function createCollisionWorld(colliders, inside) {
  const bins = new Map();
  for (const c of colliders) {
    if (!(c.minX < c.maxX && c.minZ < c.maxZ)) throw new Error('Invalid collider footprint');
    for (let ix=cell(c.minX); ix<=cell(c.maxX); ix++)
      for (let iz=cell(c.minZ); iz<=cell(c.maxZ); iz++) {
        const id=key(ix,iz);
        if (!bins.has(id)) bins.set(id,[]);
        bins.get(id).push(c);
      }
  }
  function candidates(x,z,r) {
    const found = new Set();
    for(let ix=cell(x-r); ix<=cell(x+r); ix++)
      for(let iz=cell(z-r); iz<=cell(z+r); iz++)
        for(const c of bins.get(key(ix,iz)) || []) found.add(c);
    return found;
  }
  function isBlocked(x,z,r=0.45) {
    if (!inside(x,z)) return true;
    for(const c of candidates(x,z,r)) if(overlapDepth(x,z,r,c)>0) return true;
    return false;
  }
  function canStep(x,z,nx,nz,r) {
    if (!inside(nx,nz)) return false;
    for(const c of candidates(nx,nz,r)) {
      const depth=overlapDepth(nx,nz,r,c);
      if(depth>0 && !(depth < overlapDepth(x,z,r,c)-1e-8)) return false;
    }
    return true;
  }
  // Sweep in bounded substeps, slide independently on each axis, and allow
  // movement OUT of a legacy seat or spawn overlapping an expanded collider.
  function move(x,z,dx,dz,r=0.45) {
    const count=Math.max(1,Math.ceil(Math.max(Math.abs(dx),Math.abs(dz))/STEP));
    const sx=dx/count, sz=dz/count;
    let blockedX=false, blockedZ=false;
    for(let i=0;i<count;i++) {
      if(sx && canStep(x,z,x+sx,z,r)) x+=sx;
      else if(sx) blockedX=true;
      if(sz && canStep(x,z,x,z+sz,r)) z+=sz;
      else if(sz) blockedZ=true;
    }
    return {x,z,blockedX,blockedZ};
  }
  return {isBlocked,move};
}
