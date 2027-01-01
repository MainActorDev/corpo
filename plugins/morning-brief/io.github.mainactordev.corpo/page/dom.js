// Small helpers to build the page. Every text goes in as text, never as HTML, because the texts of a brief come from strangers.

/**
 * h('p', { class: 'quiet', onclick: f }, 'Text', otherElement). What is false, null or undefined is left out.
 * @param {string} tag @param {Record<string, any>} [props] @param {...any} children @returns {HTMLElement}
 */
export function h(tag, props = {}, ...children) {
  const e = document.createElement(tag)
  for (const [name, value] of Object.entries(props)) {
    if (value === false || value === null || value === undefined) continue
    if (name.startsWith('on')) e.addEventListener(name.slice(2), value)
    else e.setAttribute(name, value === true ? '' : String(value))
  }
  e.append(...children.flat().filter(c => c !== false && c !== null && c !== undefined))
  return e
}

/**
 * Puts new content into a place. Nothing happens when it looks the same. What had the focus has it again, found by its data-key.
 * @param {HTMLElement} place @param {...any} children
 */
export function draw(place, ...children) {
  const fresh = h('div', {}, ...children)
  const old = [...place.childNodes]
  if (old.length === fresh.childNodes.length && old.every((n, i) => n.isEqualNode(fresh.childNodes[i]))) return
  const key = place.contains(document.activeElement) ? document.activeElement.getAttribute('data-key') : null
  place.replaceChildren(...fresh.childNodes)
  if (key) place.querySelector(`[data-key="${CSS.escape(key)}"]`)?.focus({ preventScroll: true })
}

// The pictures are from Lucide (lucide.dev). ISC License, Copyright (c) 2026 Lucide Icons and Contributors. Permission to use, copy,
// modify, and/or distribute this software for any purpose with or without fee is hereby granted, provided that the above copyright
// notice and this permission notice appear in all copies. The software is provided "as is" and the author disclaims all warranties.
const ICONS = {
  'thumbs-up': ['M15 5.88 14 10h5.83a2 2 0 0 1 1.92 2.56l-2.33 8A2 2 0 0 1 17.5 22H4a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2h2.76a2 2 0 0 0 1.79-1.11L12 2a3.13 3.13 0 0 1 3 3.88', 'M7 10v12'],
  'thumbs-down': ['M9 18.12 10 14H4.17a2 2 0 0 1-1.92-2.56l2.33-8A2 2 0 0 1 6.5 2H20a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2.76a2 2 0 0 0-1.79 1.11L12 22a3.13 3.13 0 0 1-3-3.88', 'M17 14V2'],
  'plus': ['M5 12h14', 'M12 5v14'],
  'minus': ['M5 12h14'],
  'check': ['M20 6 9 17l-5-5'],
  'left': ['m12 19-7-7 7-7', 'M19 12H5'],
  'right': ['M5 12h14', 'm12 5 7 7-7 7'],
  'down': ['m6 9 6 6 6-6'],
  'outside': ['M15 3h6v6', 'M10 14 21 3', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6'],
  'alert': ['M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0', 'M12 8v4', 'M12 16h.01'],
  'late': ['M12 6v6l4 2', 'M20 12v5', 'M20 21h.01', 'M21.25 8.2A10 10 0 1 0 16 21.16'],
  'plan': ['M16 2v3', 'M17 15.5v1.7l1 .625', 'M21 8.936V5a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h3.935', 'M3 9h9.873', 'M8 2v3', 'M12 17a5 5 0 1 0 10 0 5 5 0 1 0-10 0'],
  'paused': ['M2 12a10 10 0 1 0 20 0 10 10 0 1 0-20 0', 'M10 15V9', 'M14 15V9'],
  'asks': ['M2.992 16.342a2 2 0 0 1 .094 1.167l-1.065 3.29a1 1 0 0 0 1.236 1.168l3.413-.998a2 2 0 0 1 1.099.092 10 10 0 1 0-4.777-4.719', 'M9 9.5a3 2.5 0 0 1 6 0c0 2-2 2-3 3.5', 'M12 17h.01'],
  'works': ['M12 2v4', 'm16.2 7.8 2.9-2.9', 'M18 12h4', 'm16.2 16.2 2.9 2.9', 'M12 18v4', 'm4.9 19.1 2.9-2.9', 'M2 12h4', 'm4.9 4.9 2.9 2.9'],
}
/** @param {keyof typeof ICONS} name @param {string} [look] Classes. */
export function icon(name, look = '') {
  const NS = 'http://www.w3.org/2000/svg'
  const svg = document.createElementNS(NS, 'svg')
  for (const [k, v] of Object.entries({ 'viewBox': '0 0 24 24', 'fill': 'none', 'stroke': 'currentColor', 'stroke-width': '2', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', 'class': `icon ${look}`.trim(), 'data-icon': name })) svg.setAttribute(k, v)
  for (const d of ICONS[name]) {
    const path = document.createElementNS(NS, 'path')
    path.setAttribute('d', d)
    svg.append(path)
  }
  return svg
}
