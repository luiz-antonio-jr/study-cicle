const SVG_NS = 'http://www.w3.org/2000/svg';

function createSvgElement<K extends keyof SVGElementTagNameMap>(
  tag: K,
  attrs: Record<string, string>,
): SVGElementTagNameMap[K] {
  const element = document.createElementNS(SVG_NS, tag);
  for (const [key, value] of Object.entries(attrs)) {
    element.setAttribute(key, value);
  }
  return element;
}

export function createTrashIcon(): SVGSVGElement {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: '16',
    height: '16',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });

  svg.appendChild(createSvgElement('polyline', { points: '3 6 5 6 21 6' }));
  svg.appendChild(createSvgElement('path', { d: 'M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6' }));
  svg.appendChild(createSvgElement('path', { d: 'M10 11v6' }));
  svg.appendChild(createSvgElement('path', { d: 'M14 11v6' }));
  svg.appendChild(createSvgElement('path', { d: 'M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2' }));

  return svg;
}

export function createPlayIcon(): SVGSVGElement {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: '16',
    height: '16',
    fill: 'currentColor',
    'aria-hidden': 'true',
  });

  svg.appendChild(createSvgElement('polygon', { points: '6 4 20 12 6 20 6 4' }));

  return svg;
}

export function createCheckIcon(): SVGSVGElement {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: '16',
    height: '16',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2.5',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });

  svg.appendChild(createSvgElement('polyline', { points: '20 6 9 17 4 12' }));

  return svg;
}
