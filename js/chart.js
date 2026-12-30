// Gráfica de barras agrupadas en SVG, sin librerías. Un solo eje (pesos), el
// detalle al tocar o pasar el mouse, y con las flechas del teclado.
import { axisTicks } from './shop-calc.js';
import { el, signedMoney } from './ui.js';

const SVG = 'http://www.w3.org/2000/svg';

function svg(tag, attributes = {}, text = null) {
  const node = document.createElementNS(SVG, tag);
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
  if (text !== null) node.textContent = text;
  return node;
}

/** Plata corta para el eje: "$50 mil", "$1,5 M". */
export function shortMoney(value) {
  const size = Math.abs(value);
  const number = (n) => n.toLocaleString('es-CO', { maximumFractionDigits: 1 });
  const text = size >= 1e6 ? `${number(size / 1e6)} M` : size >= 1e3 ? `${number(size / 1e3)} mil` : number(size);
  return `${value < 0 ? '−' : ''}$${text}`;
}

/** Una barra que nace en el cero: recta en la base y redonda en la punta (arriba o abajo). */
function barPath(x, width, zero, end) {
  const r = Math.min(4, width / 2, Math.abs(end - zero));
  const inner = end < zero ? end + r : end - r;
  return `M${x} ${zero}V${inner}Q${x} ${end} ${x + r} ${end}H${x + width - r}Q${x + width} ${end} ${x + width} ${inner}V${zero}Z`;
}

/**
 * Pinta `buckets` ([{ label, name, … }]) con una barra por serie:
 * series = [{ key: 'total', name: 'Ventas', color: 'var(--chart-sales)' }].
 * `detail(bucket)` es el renglón extra del aviso. Se vuelve a pintar sola si cambia el ancho.
 */
export function barChart(box, { buckets, series, title, detail }) {
  box.chart?.disconnect();
  const tip = el('div', { className: 'chart__tip', role: 'status', hidden: true });
  let active = -1;

  function draw() {
    const width = box.clientWidth;
    if (!width) return;
    const height = width < 520 ? 220 : 280;
    const pad = { top: 22, right: 4, bottom: 26, left: 58 };
    const values = buckets.flatMap((b) => series.map((s) => b[s.key]));
    const ticks = axisTicks(Math.min(...values), Math.max(...values), width < 520 ? 3 : 4);
    const [low, high] = [ticks[0], ticks.at(-1)];
    const plot = { width: width - pad.left - pad.right, height: height - pad.top - pad.bottom };
    const y = (value) => pad.top + ((high - value) / (high - low)) * plot.height;
    const band = plot.width / buckets.length;
    const gap = 2;
    const bar = Math.max(2, Math.min(24, (band * 0.72 - gap * (series.length - 1)) / series.length));
    const group = bar * series.length + gap * (series.length - 1);
    const root = svg('svg', { width, height, viewBox: `0 0 ${width} ${height}`, role: 'img', 'aria-label': title, tabindex: '0', class: 'chart__svg' });

    for (const tick of ticks) {
      root.append(
        svg('line', { x1: pad.left, x2: width - pad.right, y1: y(tick), y2: y(tick), class: tick === 0 ? 'chart__zero' : 'chart__grid' }),
        svg('text', { x: pad.left - 8, y: y(tick) + 4, 'text-anchor': 'end', class: 'chart__text' }, shortMoney(tick)),
      );
    }

    const every = Math.ceil(Math.max(...buckets.map((b) => b.label.length * 7 + 8)) / band); // las fechas que caben sin pisarse
    const best = buckets.reduce((top, b, i) => (b[series[0].key] > (buckets[top]?.[series[0].key] ?? 0) ? i : top), -1);
    buckets.forEach((bucket, i) => {
      const left = pad.left + band * i;
      const start = left + (band - group) / 2;
      const slot = svg('g', { class: 'chart__slot', 'data-slot': i });
      slot.append(svg('rect', { x: left, y: pad.top, width: band, height: plot.height, class: 'chart__hit' }));
      series.forEach((s, n) => {
        if (bucket[s.key] !== 0) slot.append(svg('path', { d: barPath(start + n * (bar + gap), bar, y(0), y(bucket[s.key])), style: `fill:${s.color}` }));
      });
      root.append(slot);
      if (i % every === 0) root.append(svg('text', { x: left + band / 2, y: height - 8, 'text-anchor': 'middle', class: 'chart__text' }, bucket.label));
      if (i === best) { // solo la más alta lleva su cifra; las demás, al tocarlas
        const x = Math.min(Math.max(start + bar / 2, pad.left + 24), width - 30);
        root.append(svg('text', { x, y: y(bucket[series[0].key]) - 7, 'text-anchor': 'middle', class: 'chart__best' }, shortMoney(bucket[series[0].key])));
      }
    });

    function show(i) {
      active = i;
      for (const slot of root.querySelectorAll('.chart__slot')) slot.classList.toggle('is-active', Number(slot.dataset.slot) === i);
      tip.hidden = i < 0;
      if (i < 0) return;
      const bucket = buckets[i];
      tip.replaceChildren(
        el('span', { className: 'chart__when' }, bucket.name),
        ...series.map((s) => el('span', { className: 'chart__value' },
          el('i', { style: `background:${s.color}`, 'aria-hidden': 'true' }), el('strong', {}, signedMoney(bucket[s.key])), s.name)),
        el('small', {}, detail(bucket)),
      );
      const center = pad.left + band * (i + 0.5);
      const half = tip.offsetWidth / 2;
      tip.style.left = `${Math.min(Math.max(center, half), width - half)}px`;
    }
    const slotOf = (event) => Number(event.target.closest('[data-slot]')?.dataset.slot ?? -1);
    root.addEventListener('pointermove', (e) => show(slotOf(e)));
    root.addEventListener('pointerdown', (e) => show(slotOf(e)));
    root.addEventListener('pointerleave', (e) => { if (e.pointerType === 'mouse') show(-1); });
    root.addEventListener('blur', () => show(-1));
    root.addEventListener('keydown', (e) => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      e.preventDefault();
      show(Math.min(Math.max(active + step, 0), buckets.length - 1));
    });

    const legend = el('div', { className: 'chart__legend' },
      ...series.map((s) => el('span', {}, el('i', { style: `background:${s.color}`, 'aria-hidden': 'true' }), s.name)));
    tip.hidden = true;
    box.replaceChildren(legend, el('div', { className: 'chart__plot' }, root, tip));
  }

  draw();
  let last = box.clientWidth;
  box.chart = new ResizeObserver(() => {
    if (box.clientWidth === last) return;
    last = box.clientWidth;
    draw();
  });
  box.chart.observe(box);
}
