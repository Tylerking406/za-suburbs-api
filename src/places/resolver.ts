import { haversineKm, isInSouthAfrica, type LatLon } from '../lib/geo.js';
import { allowedTypos, containsPhrase, levenshtein, normalize, wordWindows } from '../lib/text.js';
import type { Geocoder } from '../osm/nominatim.js';
import type { PlaceRepository } from './repository.js';
import type { Area, City, Province, Suburb } from './types.js';

export interface ResolvedLocation {
  query: string | null;
  lat: number;
  lon: number;
  suburb?: Suburb;
  area?: Area;
  city?: City;
  province?: Province;
  /** dataset = matched our curated data; geocoder = found via OpenStreetMap Nominatim */
  source: 'dataset' | 'geocoder' | 'coordinates';
  /** Free-text label from the geocoder when we could not map to a known suburb. */
  displayName?: string;
}

export interface ResolverOptions {
  /** Max distance from a geocoded point to a known suburb centre for it to count as "in" that suburb. */
  snapKm?: number;
  enableGeocoderFallback?: boolean;
}

/**
 * Turns "rugby cape town", "Sandrift", or a lat/lon into a suburb + its broader area.
 * Strategy: 1) match curated dataset (with typo tolerance), 2) fall back to Nominatim and
 * snap the result to the nearest known suburb.
 */
export class LocationResolver {
  private snapKm: number;
  private fallback: boolean;

  constructor(
    private readonly repo: PlaceRepository,
    private readonly geocoder?: Geocoder,
    opts: ResolverOptions = {},
  ) {
    this.snapKm = opts.snapKm ?? 2.5;
    this.fallback = opts.enableGeocoderFallback ?? true;
  }

  async resolveText(query: string): Promise<ResolvedLocation | null> {
    const local = this.matchDataset(query);
    if (local) return local;

    // e.g. "Koeberg Road, Maitland, Cape Town": we know the city but not the street, so ask the
    // geocoder first and only fall back to "somewhere in Cape Town" if it finds nothing.
    const cityOnly = this.matchCityOnly(query);
    if (!this.fallback || !this.geocoder) return cityOnly;
    const geo = await this.geocoder.search(query);
    if (!geo) return cityOnly;

    // Prefer the suburb name Nominatim reports, then nearest centroid.
    const byName = geo.suburb ? this.repo.findSuburbByName(geo.suburb) : undefined;
    const suburb =
      byName && haversineKm(byName, geo) <= this.snapKm * 2
        ? byName
        : this.repo.nearestSuburb(geo, this.snapKm)?.suburb;
    return {
      ...this.expand(suburb),
      query,
      lat: geo.lat,
      lon: geo.lon,
      source: 'geocoder',
      displayName: geo.displayName,
    };
  }

  async resolveCoordinates(point: LatLon): Promise<ResolvedLocation> {
    const near = this.repo.nearestSuburb(point, this.snapKm);
    let displayName: string | undefined;
    let suburb = near?.suburb;
    if (!suburb && this.fallback && this.geocoder && isInSouthAfrica(point)) {
      const geo = await this.geocoder.reverse(point.lat, point.lon).catch(() => null);
      displayName = geo?.displayName;
      if (geo?.suburb) suburb = this.repo.findSuburbByName(geo.suburb);
    }
    return { ...this.expand(suburb), query: null, lat: point.lat, lon: point.lon, source: 'coordinates', displayName };
  }

  /** Match text against curated suburb/area/city names. */
  matchDataset(query: string): ResolvedLocation | null {
    const q = normalize(query);
    if (!q) return null;

    const citiesMentioned = new Set(
      this.repo
        .listCities()
        .filter((c) => [c.name, ...c.aliases].some((n) => containsPhrase(q, normalize(n))))
        .map((c) => c.id),
    );

    let best: { suburb: Suburb; score: number } | null = null;
    for (const s of this.repo.listSuburbs()) {
      const score = this.scoreNames(q, [s.name, ...s.aliases]);
      if (score <= 0) continue;
      const total = score + (citiesMentioned.has(s.cityId) ? 50 : citiesMentioned.size ? -30 : 0);
      if (!best || total > best.score) best = { suburb: s, score: total };
    }
    if (best && best.score > 0) {
      return { ...this.expand(best.suburb), query, lat: best.suburb.lat, lon: best.suburb.lon, source: 'dataset' };
    }

    // An area name on its own ("Blaauwberg") -> area level, centred on the area.
    for (const a of this.repo.listAreas()) {
      if (citiesMentioned.size && !citiesMentioned.has(a.cityId)) continue;
      if (this.scoreNames(q, [a.name, ...a.aliases]) > 0) {
        return {
          query,
          lat: a.lat,
          lon: a.lon,
          area: a,
          city: this.repo.getCity(a.cityId),
          province: this.repo.getProvince(a.provinceId),
          source: 'dataset',
        };
      }
    }

    // Just a city ("Cape Town", "Joburg, Gauteng") -> city level, no suburb.
    const cityOnly = this.matchCityOnly(query);
    if (cityOnly) {
      const words = [cityOnly.city!.name, ...cityOnly.city!.aliases, cityOnly.province?.name ?? '', 'south africa', 'sa', 'za']
        .map(normalize)
        .filter(Boolean)
        .sort((a, b) => b.length - a.length);
      let rest = ` ${q} `;
      for (const w of words) rest = rest.split(` ${w} `).join(' ');
      if (!rest.trim()) return cityOnly;
    }
    return null;
  }

  /** City-level location if exactly one known city is named in the query. */
  private matchCityOnly(query: string): ResolvedLocation | null {
    const q = normalize(query);
    const cities = this.repo
      .listCities()
      .filter((c) => [c.name, ...c.aliases].some((n) => containsPhrase(q, normalize(n))));
    if (cities.length !== 1) return null;
    const city = cities[0];
    const subs = this.repo.listSuburbs({ cityId: city.id });
    const lat = subs.reduce((s, x) => s + x.lat, 0) / subs.length;
    const lon = subs.reduce((s, x) => s + x.lon, 0) / subs.length;
    return { query, lat, lon, city, province: this.repo.getProvince(city.provinceId), source: 'dataset' };
  }

  /** Exact phrase match scores highest (longer names win), typo-tolerant match scores lower. */
  private scoreNames(q: string, names: string[]): number {
    let best = 0;
    for (const raw of names) {
      const n = normalize(raw);
      if (!n) continue;
      if (containsPhrase(q, n)) {
        best = Math.max(best, 100 + n.length);
        continue;
      }
      const size = n.split(' ').length;
      const typos = allowedTypos(n);
      if (!typos) continue;
      for (const w of wordWindows(q, size)) {
        const d = levenshtein(w, n);
        if (d <= typos) best = Math.max(best, 60 + n.length - d * 10);
      }
    }
    return best;
  }

  private expand(suburb?: Suburb): Pick<ResolvedLocation, 'suburb' | 'area' | 'city' | 'province'> {
    if (!suburb) return {};
    return {
      suburb,
      area: this.repo.getArea(suburb.areaId),
      city: this.repo.getCity(suburb.cityId),
      province: this.repo.getProvince(suburb.provinceId),
    };
  }
}
