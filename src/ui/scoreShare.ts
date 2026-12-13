export function scoreShare(mine?: number, other?: number) {
  if (mine === undefined || other === undefined || mine + other === 0) return null;
  return 100 * mine / (mine + other);
}
