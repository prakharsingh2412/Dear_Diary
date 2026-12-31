export type Font = 'serif' | 'hand' | 'sans' | 'mono';
export type Size = 'small' | 'medium' | 'large';
export interface Draft { content: string; fontFamily: Font; fontSize: Size }

export const FAMILIES: Record<Font, string> = {
  serif: "'Cormorant Garamond', serif", hand: "'Caveat', cursive",
  sans: "'Source Sans 3', sans-serif", mono: "'Courier Prime', monospace",
};
export const PIXELS: Record<Size, number> = { small: 34, medium: 44, large: 56 };
const W = 768, H = 1024, TOP = 170, GAP = 64;
const LINES_PER_PAGE = Math.ceil((H - 40 - TOP) / GAP);
const LINES_PER_SPREAD = LINES_PER_PAGE * 2;

function blank(side: 'left' | 'right') {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#f4e8c9'; g.fillRect(0, 0, W, H);
  const x = side === 'left' ? W : 0;
  const shade = g.createLinearGradient(x, 0, side === 'left' ? W - 90 : 90, 0);
  shade.addColorStop(0, 'rgba(80,50,20,.35)'); shade.addColorStop(1, 'rgba(80,50,20,0)');
  g.fillStyle = shade; g.fillRect(0, 0, W, H);
  g.fillStyle = '#a9b4bd';
  for (let y = TOP; y < H - 40; y += GAP) g.fillRect(48, y + 10, W - 96, 2);
  return c;
}

/** Wraps text to the line width, breaking words that are longer than a line. */
function wrap(g: CanvasRenderingContext2D, text: string, max: number) {
  const lines: string[] = [];
  for (const para of text.split('\n')) {
    let line = '';
    for (const token of para.split(/(\s+)/)) {
      if (line && g.measureText(line + token).width > max) { lines.push(line); line = ''; if (!token.trim()) continue; }
      for (const ch of token) {
        if (g.measureText(line + ch).width > max) { lines.push(line); line = ''; }
        line += ch;
      }
    }
    lines.push(line);
  }
  return lines;
}

function layout(d: Draft) {
  const g = document.createElement('canvas').getContext('2d')!;
  const font = `${PIXELS[d.fontSize]}px ${FAMILIES[d.fontFamily]}`;
  g.font = font;
  return { font, lines: wrap(g, d.content, W - 128) };
}

export function spreadCount(d: Draft) {
  return Math.max(1, Math.ceil(layout(d).lines.length / LINES_PER_SPREAD));
}

/** Draws one spread of an entry; later spreads continue the same entry. */
export function drawSpread(date: string, d: Draft, spreadIndex = 0): [HTMLCanvasElement, HTMLCanvasElement] {
  const pages: [HTMLCanvasElement, HTMLCanvasElement] = [blank('left'), blank('right')];
  const heading = new Date(date + 'T00:00').toLocaleDateString(undefined, { dateStyle: 'full' });
  for (const page of pages) {
    const headingContext = page.getContext('2d')!;
    headingContext.fillStyle = '#6b3f24';
    headingContext.font = "italic 500 46px 'Cormorant Garamond'";
    headingContext.fillText(spreadIndex ? `${heading} (continued)` : heading, 56, 100, W - 112);
  }

  const { font, lines } = layout(d);
  lines.slice(spreadIndex * LINES_PER_SPREAD, (spreadIndex + 1) * LINES_PER_SPREAD).forEach((line, i) => {
    const ctx = pages[i < LINES_PER_PAGE ? 0 : 1].getContext('2d')!;
    ctx.font = font; ctx.fillStyle = '#24304f';
    ctx.fillText(line, 64, TOP + (i % LINES_PER_PAGE) * GAP);
  });
  return pages;
}
