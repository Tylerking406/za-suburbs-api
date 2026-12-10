import { TtlCache } from '../lib/cache.js';
import { Throttle } from '../lib/throttle.js';
import { fetchJson, type FetchFn } from './http.js';

export interface GeocodeResult {
  lat: number;
  lon: number;
  displayName: string;
  suburb?: string;
  city?: string;
  province?: string;
}

/** Anything that can turn text into coordinates (and back). Lets you swap Nominatim for another provider. */
export interface Geocoder {
  search(query: string): Promise<GeocodeResult | null>;
  reverse(lat: number, lon: number): Promise<GeocodeResult | null>;
}

interface NominatimPlace {
  lat: string;
  lon: string;
  display_name: string;
  address?: Record<string, string>;
}

export interface NominatimOptions {
  baseUrl: string;
  userAgent: string;
  minIntervalMs: number;
  cacheTtlMs: number;
  timeoutMs: number;
  fetchFn?: FetchFn;
}

/** Client for the OpenStreetMap Nominatim geocoder, limited to South Africa. */
export class NominatimClient implements Geocoder {
  private throttle: Throttle;
  private cache: TtlCache<GeocodeResult | null>;

  constructor(private readonly opts: NominatimOptions) {
    this.throttle = new Throttle(opts.minIntervalMs);
    this.cache = new TtlCache(opts.cacheTtlMs);
  }

  search(query: string): Promise<GeocodeResult | null> {
    const params = new URLSearchParams({
      q: query,
      countrycodes: 'za',
      format: 'jsonv2',
      addressdetails: '1',
      limit: '1',
    });
    return this.cache.wrap(`s:${query.toLowerCase()}`, async () => {
      const rows = await this.get<NominatimPlace[]>(`/search?${params}`);
      return rows[0] ? toResult(rows[0]) : null;
    });
  }

  reverse(lat: number, lon: number): Promise<GeocodeResult | null> {
    const params = new URLSearchParams({
      lat: String(lat),
      lon: String(lon),
      format: 'jsonv2',
      addressdetails: '1',
      zoom: '16',
    });
    return this.cache.wrap(`r:${lat.toFixed(4)},${lon.toFixed(4)}`, async () => {
      const row = await this.get<NominatimPlace & { error?: string }>(`/reverse?${params}`);
      return row && !row.error ? toResult(row) : null;
    });
  }

  private get<T>(path: string): Promise<T> {
    return this.throttle.schedule(() =>
      fetchJson<T>('nominatim', `${this.opts.baseUrl}${path}`, {
        userAgent: this.opts.userAgent,
        timeoutMs: this.opts.timeoutMs,
        fetchFn: this.opts.fetchFn,
      }),
    );
  }
}

function toResult(p: NominatimPlace): GeocodeResult {
  const a = p.address ?? {};
  return {
    lat: Number(p.lat),
    lon: Number(p.lon),
    displayName: p.display_name,
    suburb: a.suburb ?? a.neighbourhood ?? a.quarter ?? a.residential,
    city: a.city ?? a.town ?? a.village ?? a.municipality,
    province: a.state,
  };
}
