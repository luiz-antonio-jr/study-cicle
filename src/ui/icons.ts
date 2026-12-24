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

export function createPencilIcon(): SVGSVGElement {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: '15',
    height: '15',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });

  svg.appendChild(
    createSvgElement('path', {
      d: 'M12 20h9',
    }),
  );
  svg.appendChild(
    createSvgElement('path', {
      d: 'M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z',
    }),
  );

  return svg;
}

export function createPlusIcon(): SVGSVGElement {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: '15',
    height: '15',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2.2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });

  svg.appendChild(createSvgElement('line', { x1: '12', y1: '5', x2: '12', y2: '19' }));
  svg.appendChild(createSvgElement('line', { x1: '5', y1: '12', x2: '19', y2: '12' }));

  return svg;
}

export function createCloseIcon(): SVGSVGElement {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: '15',
    height: '15',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2.2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });

  svg.appendChild(createSvgElement('line', { x1: '18', y1: '6', x2: '6', y2: '18' }));
  svg.appendChild(createSvgElement('line', { x1: '6', y1: '6', x2: '18', y2: '18' }));

  return svg;
}

export function createChevronLeftIcon(): SVGSVGElement {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: '18',
    height: '18',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2.2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });

  svg.appendChild(createSvgElement('polyline', { points: '15 18 9 12 15 6' }));

  return svg;
}

export function createChevronRightIcon(): SVGSVGElement {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: '18',
    height: '18',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2.2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });

  svg.appendChild(createSvgElement('polyline', { points: '9 18 15 12 9 6' }));

  return svg;
}

export function createSmallCheckIcon(): SVGSVGElement {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: '12',
    height: '12',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '3.2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });

  svg.appendChild(createSvgElement('polyline', { points: '20 6 9 17 4 12' }));

  return svg;
}

export function createSlidersIcon(): SVGSVGElement {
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

  svg.appendChild(createSvgElement('line', { x1: '4', y1: '21', x2: '4', y2: '14' }));
  svg.appendChild(createSvgElement('line', { x1: '4', y1: '10', x2: '4', y2: '3' }));
  svg.appendChild(createSvgElement('line', { x1: '12', y1: '21', x2: '12', y2: '12' }));
  svg.appendChild(createSvgElement('line', { x1: '12', y1: '8', x2: '12', y2: '3' }));
  svg.appendChild(createSvgElement('line', { x1: '20', y1: '21', x2: '20', y2: '16' }));
  svg.appendChild(createSvgElement('line', { x1: '20', y1: '12', x2: '20', y2: '3' }));
  svg.appendChild(createSvgElement('line', { x1: '1', y1: '14', x2: '7', y2: '14' }));
  svg.appendChild(createSvgElement('line', { x1: '9', y1: '8', x2: '15', y2: '8' }));
  svg.appendChild(createSvgElement('line', { x1: '17', y1: '16', x2: '23', y2: '16' }));

  return svg;
}

export function createChevronUpIcon(): SVGSVGElement {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: '15',
    height: '15',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2.2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });

  svg.appendChild(createSvgElement('polyline', { points: '18 15 12 9 6 15' }));

  return svg;
}

export function createChevronDownIcon(): SVGSVGElement {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: '15',
    height: '15',
    fill: 'none',
    stroke: 'currentColor',
    'stroke-width': '2.2',
    'stroke-linecap': 'round',
    'stroke-linejoin': 'round',
    'aria-hidden': 'true',
  });

  svg.appendChild(createSvgElement('polyline', { points: '6 9 12 15 18 9' }));

  return svg;
}

export function createGripVerticalIcon(): SVGSVGElement {
  const svg = createSvgElement('svg', {
    viewBox: '0 0 24 24',
    width: '15',
    height: '15',
    fill: 'currentColor',
    'aria-hidden': 'true',
  });

  svg.appendChild(createSvgElement('circle', { cx: '9', cy: '6', r: '1.5' }));
  svg.appendChild(createSvgElement('circle', { cx: '15', cy: '6', r: '1.5' }));
  svg.appendChild(createSvgElement('circle', { cx: '9', cy: '12', r: '1.5' }));
  svg.appendChild(createSvgElement('circle', { cx: '15', cy: '12', r: '1.5' }));
  svg.appendChild(createSvgElement('circle', { cx: '9', cy: '18', r: '1.5' }));
  svg.appendChild(createSvgElement('circle', { cx: '15', cy: '18', r: '1.5' }));

  return svg;
}
