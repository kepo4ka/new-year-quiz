const SHAPES = [
  '<path d="M50 10 L93 85 H7 Z"/>',
  '<circle cx="50" cy="50" r="39"/>',
  '<rect x="13" y="13" width="74" height="74" rx="12"/>',
  '<path d="M50 7 L93 50 L50 93 L7 50 Z"/>',
];

export const OPTION_SHAPE_NAMES = ['Треугольник', 'Круг', 'Квадрат', 'Ромб'];

/** SVG-фигура варианта ответа: цвет наследуется через currentColor. */
export function shapeSvg(index: number, className = 'nyq-shape'): string {
  const path = SHAPES[index % SHAPES.length];
  return `<svg class="${className}" viewBox="0 0 100 100" aria-hidden="true" focusable="false" fill="currentColor">${path}</svg>`;
}
