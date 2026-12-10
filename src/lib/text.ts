/** Lower-case, strip accents and punctuation, collapse whitespace. "Bo-Kaap" -> "bo kaap" */
export function normalize(input: string): string {
  return input
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

export function slugify(input: string): string {
  return normalize(input).replace(/ /g, '-');
}

/** Classic Levenshtein edit distance (small strings only). */
export function levenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const curr = [i];
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    prev = curr;
  }
  return prev[b.length];
}

/** How many typos we tolerate for a name of this length. */
export function allowedTypos(name: string): number {
  if (name.length <= 4) return 0;
  if (name.length <= 8) return 1;
  return 2;
}

/** True if `phrase` occurs in `text` on word boundaries (both already normalized). */
export function containsPhrase(text: string, phrase: string): boolean {
  return ` ${text} `.includes(` ${phrase} `);
}

/** All contiguous word windows of `size` words. */
export function wordWindows(text: string, size: number): string[] {
  const words = text.split(' ').filter(Boolean);
  const out: string[] = [];
  for (let i = 0; i + size <= words.length; i++) out.push(words.slice(i, i + size).join(' '));
  return out;
}
