/** Outils couleur partagés (encre auto-contrastée, comme sur l'ancien éditeur). */

export function hexToRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.replace("#", "").slice(0, 6), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

/** Luminance relative WCAG (0 = noir, 1 = blanc). */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrastRatio(a: string, b: string): number {
  const [l1, l2] = [relativeLuminance(a), relativeLuminance(b)].sort((x, y) => y - x) as [number, number];
  return (l1 + 0.05) / (l2 + 0.05);
}

/** Encre par défaut lisible sur le support : encre bleu nuit sur fond clair, blanc sur fond foncé. */
export function contrastInk(supportHex: string): string {
  return contrastRatio("#1D1A39", supportHex) >= contrastRatio("#FFFFFF", supportHex) ? "#1D1A39" : "#FFFFFF";
}

export function isLight(hex: string): boolean {
  return relativeLuminance(hex) > 0.45;
}
