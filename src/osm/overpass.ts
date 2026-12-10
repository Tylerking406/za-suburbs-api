import { TtlCache } from '../lib/cache.js';
import { fetchJson, type FetchFn } from './http.js';

export interface OsmElement {
  type: 'node' | 'way' | 'relation';
  id: number;
  lat?: number;
  lon?: number;
  center?: { lat: number; lon: number };
  tags?: Record<string, string>;
}

export interface OverpassOptions {
  url: string;
  userAgent: string;
  cacheTtlMs: number;
  timeoutMs: number;
  fetchFn?: FetchFn;
}

/** Minimal Overpass API client (OpenStreetMap feature queries). */
export class OverpassClient {
  private cache: TtlCache<OsmElement[]>;

  constructor(private readonly opts: OverpassOptions) {
    this.cache = new TtlCache(opts.cacheTtlMs);
  }

  query(ql: string): Promise<OsmElement[]> {
    return this.cache.wrap(ql, async () => {
      const body = new URLSearchParams({ data: ql });
      const json = await fetchJson<{ elements: OsmElement[] }>('overpass', this.opts.url, {
        method: 'POST',
        body,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        userAgent: this.opts.userAgent,
        timeoutMs: this.opts.timeoutMs,
        fetchFn: this.opts.fetchFn,
      });
      return json.elements ?? [];
    });
  }
}

/** Build a query for features matching `filter` within `radiusM` of any of the points. */
export function aroundQuery(filter: string, points: { lat: number; lon: number }[], radiusM: number): string {
  const r = Math.round(radiusM);
  const parts = points.map((p) => `nwr${filter}(around:${r},${p.lat.toFixed(6)},${p.lon.toFixed(6)});`).join('');
  return `[out:json][timeout:25];(${parts});out center tags;`;
}

export function elementPosition(el: OsmElement): { lat: number; lon: number } | null {
  if (el.lat !== undefined && el.lon !== undefined) return { lat: el.lat, lon: el.lon };
  if (el.center) return el.center;
  return null;
}
