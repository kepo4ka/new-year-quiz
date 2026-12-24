import qrcode from 'qrcode-generator';

/** SVG-код QR как строка: вставляется прямо в разметку. */
export function qrSvg(text: string, cellSize = 7, margin = 2): string {
  const qr = qrcode(0, 'M');
  qr.addData(text);
  qr.make();
  return qr.createSvgTag({ cellSize, margin, scalable: true });
}

export function joinLink(roomCode: string): string {
  const base = typeof location !== 'undefined' ? `${location.origin}${location.pathname}` : '';
  return `${base}#/play?code=${roomCode}`;
}
