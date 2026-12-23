// Fixed-size foreground-only samples. No identifiers, network payloads, or uploads.
export function createPerfMetrics(capacity = 1800) {
  if (!Number.isInteger(capacity) || capacity < 1) throw new RangeError('capacity');
  const frames = new Float64Array(capacity);
  const cpu = new Float64Array(capacity);
  const render = new Float64Array(capacity);
  let cursor = 0, length = 0, cpuCursor = 0, cpuLength = 0;
  let total = 0, over50 = 0, over100 = 0, over250 = 0, maxMs = 0;
  let contextLost = 0, contextRestored = 0, remoteVisible = 0, remoteCulled = 0;
  let info = {calls:0,triangles:0,lines:0,points:0,textures:0,geometries:0,programs:0};
  function recordFrame(ms) {
    if (!Number.isFinite(ms) || ms <= 0) return;
    frames[cursor] = ms;
    cursor = (cursor + 1) % capacity;
    length = Math.min(length + 1, capacity);
    total++;
    if (ms > 50) over50++;
    if (ms > 100) over100++;
    if (ms > 250) over250++;
    maxMs = Math.max(maxMs, ms);
  }
  function recordWork(cpuMs, renderMs, rendererInfo) {
    if (!Number.isFinite(cpuMs) || cpuMs < 0 || !Number.isFinite(renderMs) || renderMs < 0) return;
    cpu[cpuCursor] = cpuMs;
    render[cpuCursor] = renderMs;
    cpuCursor = (cpuCursor + 1) % capacity;
    cpuLength = Math.min(cpuLength + 1, capacity);
    // Reuse scalar storage. Counters are counts, NOT GPU/VRAM byte measurements.
    if(rendererInfo) {
      info.calls=rendererInfo.render.calls;
      info.triangles=rendererInfo.render.triangles;
      info.lines=rendererInfo.render.lines;
      info.points=rendererInfo.render.points;
      info.textures=rendererInfo.memory.textures;
      info.geometries=rendererInfo.memory.geometries;
      info.programs=rendererInfo.programs?.length ?? 0;
    }
  }
  function summarize(values, size) {
    if (!size) return {mean:0,p50:0,p95:0,p99:0,max:0};
    const ordered = values.slice(0,size).sort();
    let sum=0;
    for (let i=0;i<size;i++) sum+=ordered[i];
    const round = n => Number(n.toFixed(2));
    // Nearest rank quantile; evaluate only on explicit diagnostic read, not per frame.
    const at = p => round(ordered[Math.max(0,Math.ceil(p*size)-1)]);
    return {mean:round(sum/size),p50:at(.5),p95:at(.95),p99:at(.99),max:round(ordered[size-1])};
  }
  function snapshot(){
    let recent50=0,recent100=0,recent250=0;
    for(let i=0;i<length;i++){
      if(frames[i]>50)recent50++;
      if(frames[i]>100)recent100++;
      if(frames[i]>250)recent250++;
    }
    return {
      sampleCapacity:capacity, frameSamples:length, foregroundFrames:total,
      frameMs:summarize(frames,length),
      cpuFrameMs:summarize(cpu,cpuLength),
      renderSubmitMs:summarize(render,cpuLength),
      hitchRecent:{over50Ms:recent50,over100Ms:recent100,over250Ms:recent250},
      hitchSession:{over50Ms:over50,over100Ms:over100,over250Ms:over250,maxMs:Number(maxMs.toFixed(2))},
      resources:{...info},contextLost,contextRestored, remoteVisible,remoteCulled,
    };
  }
  return {
    recordFrame,recordWork,snapshot,
    setRemoteCounts(visible,culled){remoteVisible=visible;remoteCulled=culled;},
    contextLost(){contextLost++;},contextRestored(){contextRestored++;},
  };
}

// Avoid redundant DOM writes, not event delivery or gameplay checks.
export function writeText(element,text) {
  if(!element||element.textContent===text)return false;
  element.textContent=text;
  return true;
}

// Perspective far clipping uses view-space depth, not radial distance. The
// largest possible visible radius is at a corner of the far plane, particularly
// on a wide phone. Add 24m for orbit (max 16m) + avatar/bike/name bounds.
export function remoteVisibilityRadius(far,aspect,fov) {
  const tanHalf=Math.tan(fov*Math.PI/360);
  return far*Math.hypot(1,tanHalf,tanHalf*aspect)+24;
}
export function remoteCouldBeVisible(x,z,playerX,playerZ,far,aspect=1,fov=52) {
  const radius=remoteVisibilityRadius(far,aspect,fov);
  const dx=x-playerX,dz=z-playerZ;
  return dx*dx+dz*dz <= radius*radius;
}
