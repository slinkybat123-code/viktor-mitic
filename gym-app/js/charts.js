// Small SVG charts drawn at real pixel size. They redraw when their box changes size.
const DAY = 86400000;
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const observers = new WeakMap();

/**
 * Line chart. series: [{ points: [{t,v}], cls, dots, label }]. opts: { fmt, goal }
 */
export function lineChart(host, series, opts = {}) {
  const svg = host.querySelector('svg') || host.appendChild(document.createElementNS('http://www.w3.org/2000/svg', 'svg'));
  const draw = () => {
    const W = host.clientWidth, H = host.clientHeight;
    if (!W || !H) return;
    const all = series.flatMap(s => s.points);
    if (all.length < 2) { svg.innerHTML = `<text x="${W / 2}" y="${H / 2}" text-anchor="middle" class="empty-t">Not enough data yet</text>`; return; }
    const fmt = opts.fmt || (v => v.toFixed(1));
    const small = W < 520;
    const pl = small ? 38 : 48, pr = 12, pt = 14, pb = 26;
    let t0 = Math.min(...all.map(p => p.t)), t1 = Math.max(...all.map(p => p.t));
    if (t1 - t0 < DAY) t1 = t0 + DAY;
    let v0 = Math.min(...all.map(p => p.v)), v1 = Math.max(...all.map(p => p.v));
    if (opts.goal != null) { v0 = Math.min(v0, opts.goal); v1 = Math.max(v1, opts.goal); }
    const padV = (v1 - v0) * 0.12 || 1; v0 -= padV; v1 += padV;
    const x = t => pl + (t - t0) / (t1 - t0) * (W - pl - pr);
    const y = v => pt + (1 - (v - v0) / (v1 - v0)) * (H - pt - pb);
    const ticks = 4, grid = [];
    for (let i = 0; i <= ticks; i++) {
      const v = v0 + (v1 - v0) * i / ticks;
      grid.push(`<line class="grid" x1="${pl}" x2="${W - pr}" y1="${y(v)}" y2="${y(v)}"/><text class="tick" x="${pl - 6}" y="${y(v) + 4}" text-anchor="end">${esc(fmt(v))}</text>`);
    }
    const nX = small ? 3 : 5, xl = [];
    for (let i = 0; i <= nX; i++) {
      const t = t0 + (t1 - t0) * i / nX;
      const d = new Date(t);
      xl.push(`<text class="tick" x="${x(t)}" y="${H - 6}" text-anchor="${i === 0 ? 'start' : i === nX ? 'end' : 'middle'}">${d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</text>`);
    }
    const paths = series.map(s => {
      if (!s.points.length) return '';
      const d = s.points.map((p, i) => `${i ? 'L' : 'M'}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`).join('');
      const dots = s.dots ? s.points.map(p => `<circle class="${s.cls}-dot" cx="${x(p.t).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="2.4"/>`).join('') : '';
      return `<path class="${s.cls}" d="${d}"/>${dots}`;
    }).join('');
    const goal = opts.goal != null ? `<line class="goal" x1="${pl}" x2="${W - pr}" y1="${y(opts.goal)}" y2="${y(opts.goal)}"/><text class="tick goal-t" x="${W - pr}" y="${y(opts.goal) - 5}" text-anchor="end">goal</text>` : '';
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = grid.join('') + xl.join('') + goal + paths;
  };
  observers.get(host)?.disconnect();
  const ro = new ResizeObserver(draw);
  ro.observe(host);
  observers.set(host, ro);
  draw();
}

/** Horizontal bars as HTML rows. items: [{ label, value, text, cls }] */
export function bars(items, max) {
  const m = max ?? Math.max(1, ...items.map(i => Math.abs(i.value)));
  return items.map(i => `<div class="bar-row"><span class="bar-l">${esc(i.label)}</span><span class="bar-track"><span class="bar ${i.cls || ''}" style="width:${Math.min(100, Math.abs(i.value) / m * 100).toFixed(1)}%"></span></span><span class="bar-v">${esc(i.text ?? i.value)}</span></div>`).join('');
}

export { esc };
