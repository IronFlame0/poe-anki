const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export async function stamp(seal?: HTMLElement | null) {
  if (!seal?.animate || reduced()) return;
  const pressed = seal.animate([
    { transform: 'scale(1)' },
    { transform: 'translateY(3px) scale(.86)', offset: .62, filter: 'brightness(.78)' },
    { transform: 'scale(.96)' },
  ], { duration: 120, easing: 'ease-out' });
  await pressed.finished.catch(() => {});
}

// Animate a visual copy so the next card is already underneath the turning leaf.
export function turn(page: HTMLElement | null, reverse: boolean) {
  if (!page?.isConnected || reduced() || !page.animate) return;
  const rect = page.getBoundingClientRect();
  const leaf = document.createElement('div');
  leaf.className = 'turn-leaf';
  leaf.inert = true;
  leaf.setAttribute('aria-hidden', 'true');
  Object.assign(leaf.style, {
    left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px',
    transform: reverse ? 'scaleX(-1)' : 'none',
  });
  const paper = document.createElement('div');
  paper.className = 'turn-paper';
  const copy = page.cloneNode(true) as HTMLElement;
  if (reverse) copy.style.transform = 'scaleX(-1)';
  paper.append(copy);
  const fold = document.createElement('div');
  fold.className = 'turn-fold';
  leaf.append(paper, fold);
  document.body.append(leaf);
  const timing = { duration: 400, easing: 'cubic-bezier(.32,.05,.32,1)', fill: 'both' } as const;
  const sweep = paper.animate([
    { clipPath: 'inset(0 0% 0 0 round 0)' },
    { clipPath: 'inset(0 48% 0 0 round 0 12% 5% 0)' },
    { clipPath: 'inset(0 100% 0 0 round 0)' },
  ], timing);
  fold.animate([
    { left: '100%', transform: 'scaleX(0)', opacity: 0 },
    { left: '52%', transform: 'scaleX(1) skewY(-7deg)', opacity: 1 },
    { left: '0%', transform: 'scaleX(0)', opacity: 0 },
  ], timing);
  void sweep.finished.catch(() => {}).finally(() => leaf.remove());
}
