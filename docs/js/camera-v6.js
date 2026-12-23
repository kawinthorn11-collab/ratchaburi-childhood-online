// Independent pointer owners prevent walking, touch buttons, and camera drags
// from stealing each other's gestures. Coordinates are CSS pixels, not DPR.
const TAU = Math.PI * 2;
export const CAMERA_V6 = Object.freeze({
  yaw: 0, pitch: 0.34, distance: 9.8,
  minPitch: 0.02, maxPitch: 1.24, minDistance: 2.7, maxDistance: 16,
  threshold: 6,
});
const finite = (value, fallback) => Number.isFinite(value) ? value : fallback;
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
export const normalizeYaw = value => ((finite(value, 0) + Math.PI) % TAU + TAU) % TAU - Math.PI;

export function createOrbitCamera(initial={}) {
  let yaw=normalizeYaw(initial.yaw);
  let pitch=clamp(finite(initial.pitch,CAMERA_V6.pitch),CAMERA_V6.minPitch,CAMERA_V6.maxPitch);
  let distance=clamp(finite(initial.distance,CAMERA_V6.distance),CAMERA_V6.minDistance,CAMERA_V6.maxDistance);
  let pointer=null;
  function rotate(deltaYaw,deltaPitch=0) {
    yaw=normalizeYaw(yaw+finite(deltaYaw,0));
    pitch=clamp(pitch+finite(deltaPitch,0),CAMERA_V6.minPitch,CAMERA_V6.maxPitch);
  }
  function zoomBy(delta) {
    distance=clamp(distance+finite(delta,0),CAMERA_V6.minDistance,CAMERA_V6.maxDistance);
    return distance;
  }
  function begin(id,x,y,kind='mouse') {
    if(pointer || id==null || !Number.isFinite(x) || !Number.isFinite(y))return false;
    pointer={id,x,y,startX:x,startY:y,kind,moved:false};
    return true;
  }
  function move(id,x,y) {
    if(!pointer || pointer.id!==id || !Number.isFinite(x) || !Number.isFinite(y))return false;
    if(!pointer.moved) {
      if(Math.hypot(x-pointer.startX,y-pointer.startY)<CAMERA_V6.threshold)return false;
      pointer.moved=true;
    }
    const touch=pointer.kind==='touch';
    rotate(-(x-pointer.x)*(touch?.010:.006), (y-pointer.y)*(touch?.007:.005));
    pointer.x=x;pointer.y=y;
    return true;
  }
  function end(id) {
    if(!pointer || pointer.id!==id)return false;
    pointer=null;return true;
  }
  function cancel(){pointer=null;}
  function reset(facing) {
    cancel();
    yaw=Number.isFinite(facing)?normalizeYaw(facing+Math.PI):CAMERA_V6.yaw;
    pitch=CAMERA_V6.pitch;distance=CAMERA_V6.distance;
  }
  return {
    get yaw(){return yaw;}, get pitch(){return pitch;},get distance(){return distance;},
    get pointerId(){return pointer?.id??null;}, get dragging(){return !!pointer?.moved;},
    getState:()=>({yaw,pitch,distance,pointerId:pointer?.id??null,dragging:!!pointer?.moved}),
    begin,move,end,cancel,rotate,zoomBy,reset,
  };
}

export function createJoystickInput() {
  let id=null,dx=0,dy=0;
  function move(pointerId,x,y,cx,cy,radius){
    if(pointerId!==id||id===null||![x,y,cx,cy,radius].every(Number.isFinite)||radius<=0)return false;
    const ox=x-cx,oy=y-cy,denom=Math.max(radius,Math.hypot(ox,oy));
    dx=ox/denom;dy=oy/denom;return true;
  }
  function begin(pointerId,x,y,cx,cy,radius) {
    if(id!==null||pointerId==null||![x,y,cx,cy,radius].every(Number.isFinite)||radius<=0)return false;
    id=pointerId;return move(pointerId,x,y,cx,cy,radius);
  }
  function cancel(){id=null;dx=dy=0;}
  function end(pointerId){if(id===null||pointerId!==id)return false;cancel();return true;}
  return {
    get active(){return id!==null;}, get id(){return id;},
    get dx(){return dx;},get dy(){return dy;},
    begin,move,end,cancel,
  };
}

// Camera is always placed relative to the currently rendered avatar,
// rather than easing its world position (which yaws while strafing).
export function orbitPosition(x,y,z,yaw,pitch,distance) {
  const radius=Math.cos(pitch)*distance;
  return {x:x+Math.sin(yaw)*radius,y:y+1.9+Math.sin(pitch)*distance,z:z+Math.cos(yaw)*radius};
}
