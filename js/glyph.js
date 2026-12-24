// 走动、转手机、升降手机画成三种不同的图，一眼能分清该动脚还是动手。
const arrow = { left: 'M34 28H12m8-9l-9 9 9 9', right: 'M22 28h22m-8-9l9 9-9 9', up: 'M28 34V12m-9 8l9-9 9 9', down: 'M28 22v22m-9-8l9 9 9-9', forward: 'M28 30V8m-9 8l9-9 9 9', back: 'M28 6v22m-9-8l9 9 9-9' };
const wrap = s => `<svg viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${s}</svg>`;
const feet = (x, y) => `<g fill="currentColor" stroke="none" transform="translate(${x} ${y})"><ellipse cx="-6" cy="0" rx="4" ry="7"/><ellipse cx="6" cy="-4" rx="4" ry="7"/></g>`;
const phone = (x, y, w = 16, h = 28) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="4"/>`;

export function glyph(act) {
  const [k, d] = act.split('-');
  if (k === 'walk') return wrap(d === 'left' || d === 'right'
    ? `<g transform="translate(0 -12)"><path d="${arrow[d]}"/></g>${feet(28, 44)}`
    : d === 'forward' ? `<path d="${arrow.forward}"/>${feet(28, 46)}` : `<g transform="translate(0 20)"><path d="${arrow.back}"/></g>${feet(28, 13)}`);
  if (k === 'lift') return wrap(`${phone(6, 14)}<g transform="translate(12 0)"><path d="${arrow[d]}"/></g>`);
  if (k === 'turn') return wrap({
    left: `${phone(20, 22)}<path d="M42 16C34 6 20 6 13 14m0-9v9h9"/>`, right: `${phone(20, 22)}<path d="M14 16C22 6 36 6 43 14m0-9v9h-9"/>`,
    up: `${phone(10, 14)}<path d="M36 44c10-8 10-22 3-30m-7 6l7-7 7 5"/>`, down: `${phone(10, 14)}<path d="M36 12c10 8 10 22 3 30m-7-6l7 7 7-5"/>` }[d]);
  if (k === 'roll') return wrap(`<g transform="rotate(${d === 'cw' ? -18 : 18} 28 32)">${phone(20, 18)}</g>` + (d === 'cw' ? '<path d="M14 14C22 4 36 4 43 12m0-9v9h-9"/>' : '<path d="M42 14C34 4 20 4 13 12m0-9v9h9"/>'));
  if (k === 'ok') return wrap('<path d="M12 29l11 11 21-24"/>');
  if (k === 'zoom') return wrap('<circle cx="24" cy="24" r="15"/><path d="M35 35l12 12M24 17v14M17 24h14"/>');
  if (k === 'find') return wrap('<path d="M8 18V8h10M38 8h10v10M48 38v10H38M18 48H8V38"/><circle cx="28" cy="23" r="6"/><path d="M17 41c0-12 22-12 22 0"/>');
  if (k === 'half') return wrap('<circle cx="28" cy="15" r="8"/><path d="M12 42c0-22 32-22 32 0M8 48h40"/>');
  return wrap('<circle cx="28" cy="17" r="9"/><path d="M11 48c0-24 34-24 34 0"/>');
}
