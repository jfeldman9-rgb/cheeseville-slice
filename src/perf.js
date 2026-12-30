// Frame timing: overall, the busiest wave, and while the court turns.
export class Perf {
  constructor(max = 36000) { this.max = max; this.stutter = 0; this.all = []; this.busy = []; this.turn = []; this.peak = 0; this.draws = 0; this.tris = 0; }
  scene(r) { if (r.calls > this.draws) this.draws = r.calls; if (r.triangles > this.tris) this.tris = r.triangles; }
  add(ms, cats, turning) {
    if (!(ms > 0) || ms > 1000) return;
    if (ms > 33.4) this.stutter++;
    this.all.push(ms); if (this.all.length > this.max) this.all.shift();
    if (cats > this.peak) this.peak = cats;
    if (cats >= Math.max(6, this.peak * 0.75)) this.busy.push(ms); if (turning) this.turn.push(ms);
  }
  static sum(l) {
    if (!l.length) return 'no samples';
    const s = [...l].sort((a, b) => b - a), avg = l.reduce((a, b) => a + b, 0) / l.length, low = s.slice(0, Math.max(1, Math.ceil(l.length / 100))).reduce((a, b, _, k) => a + b / k.length, 0);
    return `${(1000 / avg).toFixed(1)} fps, 1% low ${(1000 / low).toFixed(1)}, >20ms ${l.filter(x => x > 20).length}, >33ms ${l.filter(x => x > 33).length}, n=${l.length}`;
  }
  // The small player-facing overlay (?stats=1).
  brief(view, quality) {
    const l = this.all, i = view.renderer.info.render, m = performance.memory, last = l.slice(-30); if (!l.length) return 'measuring';
    const avg = a => a.reduce((x, y) => x + y, 0) / a.length, low = [...l].sort((a, b) => b - a).slice(0, Math.ceil(l.length / 100));
    return `FPS ${(1000 / avg(last)).toFixed(0)} avg ${(1000 / avg(l)).toFixed(0)}\nlow ${(1000 / avg(low)).toFixed(0)} >33ms ${this.stutter}\ndraws ${i.calls}\ntris ${(i.triangles / 1000).toFixed(0)}k\nsharp ${view.ratio.toFixed(2)}${quality && quality.at ? ` step ${quality.at}` : ''}${quality && quality.now.half ? ' half' : ''}${m ? `\nheap ${(m.usedJSHeapSize / 1048576).toFixed(0)} MB` : ''}`;
  }
  // The numbers worth sending home after a night, in plain text.
  card(view, quality, title) {
    const f = l => { if (!l.length) return 'none'; const s = [...l].sort((a, b) => b - a), n = Math.max(1, Math.ceil(l.length / 100)), avg = l.reduce((a, b) => a + b, 0) / l.length; return `${(1000 / avg).toFixed(1)} fps, slowest 1% ${(1000 / (s.slice(0, n).reduce((a, b) => a + b, 0) / n)).toFixed(0)} fps`; };
    return `${title}\nWhole night: ${f(this.all)}\nBusiest (${this.peak} cats): ${f(this.busy)}\nFrames over 33 ms: ${this.stutter} of ${this.all.length}\nMost drawn: ${this.draws} draw calls, ${Math.round(this.tris / 1000)}k triangles\nPicture: ${view.ratio.toFixed(2)}x, ${view.tier.name}, ${view.post.path}${view.post.hdr ? ' ' + view.post.hdr : ''}, step ${quality.at} of ${quality.levels.length - 1}${quality.now.half ? ', every second frame' : ''}\nScreen: ${view.size.w} x ${view.size.h} at ${devicePixelRatio}x, about ${view.memory().toFixed(0)} MB`;
  }
  report(view) {
    const i = view.renderer.info;
    return `all   ${Perf.sum(this.all)}\nbusy  ${Perf.sum(this.busy)} (peak ${this.peak} cats)\nturn  ${Perf.sum(this.turn)}\ndraws ${i.render.calls}, tris ${i.render.triangles}, geos ${i.memory.geometries}, tex ${i.memory.textures}\nabout ${view.memory().toFixed(0)} MB GPU textures and buffers, ratio ${view.ratio}`;
  }
}
