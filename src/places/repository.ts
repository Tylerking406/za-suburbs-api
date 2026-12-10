import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { centroid, haversineKm, type LatLon } from '../lib/geo.js';
import { allowedTypos, levenshtein, normalize, slugify } from '../lib/text.js';
import type { Area, City, Province, RawProvinceFile, Suburb } from './types.js';

export interface SuburbSearchHit {
  suburb: Suburb;
  score: number;
}

/** In-memory index of provinces -> cities -> areas -> suburbs. */
export class PlaceRepository {
  private provinces = new Map<string, Province>();
  private cities = new Map<string, City>();
  private areas = new Map<string, Area>();
  private suburbs = new Map<string, Suburb>();

  constructor(files: RawProvinceFile[]) {
    for (const file of files) this.ingest(file);
  }

  static loadFromDir(dir: string): PlaceRepository {
    const files = readdirSync(dir)
      .filter((f) => f.endsWith('.json'))
      .sort()
      .map((f) => JSON.parse(readFileSync(join(dir, f), 'utf8')) as RawProvinceFile);
    return new PlaceRepository(files);
  }

  private ingest(file: RawProvinceFile) {
    const provinceId = slugify(file.province.name);
    this.provinces.set(provinceId, { id: provinceId, name: file.province.name, code: file.province.code });

    for (const rc of file.cities) {
      const cityId = slugify(rc.name);
      if (this.cities.has(cityId)) throw new Error(`Duplicate city id "${cityId}"`);
      this.cities.set(cityId, {
        id: cityId,
        name: rc.name,
        municipality: rc.municipality,
        aliases: rc.aliases ?? [],
        provinceId,
      });

      for (const ra of rc.areas) {
        const areaId = `${cityId}/${slugify(ra.name)}`;
        if (this.areas.has(areaId)) throw new Error(`Duplicate area id "${areaId}"`);
        const suburbIds: string[] = [];
        for (const rs of ra.suburbs) {
          const id = `${cityId}/${slugify(rs.name)}`;
          if (this.suburbs.has(id)) throw new Error(`Duplicate suburb id "${id}" (a suburb may belong to one area only)`);
          this.suburbs.set(id, {
            id,
            name: rs.name,
            aliases: rs.aliases ?? [],
            lat: rs.lat,
            lon: rs.lon,
            osm: rs.osm,
            areaId,
            cityId,
            provinceId,
          });
          suburbIds.push(id);
        }
        const c = centroid(ra.suburbs);
        this.areas.set(areaId, {
          id: areaId,
          name: ra.name,
          aliases: ra.aliases ?? [],
          cityId,
          provinceId,
          suburbIds,
          lat: c.lat,
          lon: c.lon,
        });
      }
    }
  }

  /* ---------- lookups ---------- */

  listProvinces(): Province[] {
    return [...this.provinces.values()];
  }
  listCities(provinceId?: string): City[] {
    return [...this.cities.values()].filter((c) => !provinceId || c.provinceId === provinceId);
  }
  listAreas(cityId?: string): Area[] {
    return [...this.areas.values()].filter((a) => !cityId || a.cityId === cityId);
  }
  listSuburbs(filter: { cityId?: string; areaId?: string } = {}): Suburb[] {
    return [...this.suburbs.values()].filter(
      (s) => (!filter.cityId || s.cityId === filter.cityId) && (!filter.areaId || s.areaId === filter.areaId),
    );
  }
  getProvince(id: string) {
    return this.provinces.get(id);
  }
  getCity(id: string) {
    return this.cities.get(id);
  }
  getArea(id: string) {
    return this.areas.get(id);
  }
  getSuburb(id: string) {
    return this.suburbs.get(id);
  }
  suburbsInArea(areaId: string): Suburb[] {
    return (this.areas.get(areaId)?.suburbIds ?? []).map((id) => this.suburbs.get(id)!);
  }

  /** Nearest known suburb centre within `maxKm`. */
  nearestSuburb(point: LatLon, maxKm = Infinity, candidates?: Suburb[]): { suburb: Suburb; distanceKm: number } | null {
    let best: { suburb: Suburb; distanceKm: number } | null = null;
    for (const s of candidates ?? this.suburbs.values()) {
      const d = haversineKm(point, s);
      if (d <= maxKm && (!best || d < best.distanceKm)) best = { suburb: s, distanceKm: d };
    }
    return best;
  }

  /** Find a suburb by exact (normalised) name or alias, optionally within a city. */
  findSuburbByName(name: string, cityId?: string): Suburb | undefined {
    const n = normalize(name);
    if (!n) return undefined;
    for (const s of this.suburbs.values()) {
      if (cityId && s.cityId !== cityId) continue;
      if (normalize(s.name) === n || s.aliases.some((a) => normalize(a) === n)) return s;
    }
    return undefined;
  }

  /** Autocomplete-style search: prefix > substring > fuzzy. */
  searchSuburbs(query: string, opts: { cityId?: string; areaId?: string; limit?: number } = {}): SuburbSearchHit[] {
    const q = normalize(query);
    if (!q) return [];
    const hits: SuburbSearchHit[] = [];
    for (const s of this.listSuburbs(opts)) {
      let best = 0;
      for (const name of [s.name, ...s.aliases].map(normalize)) {
        let score = 0;
        if (name === q) score = 100;
        else if (name.startsWith(q)) score = 80 - (name.length - q.length) * 0.1;
        else if (name.includes(q)) score = 60;
        else {
          const d = levenshtein(q, name.slice(0, Math.max(q.length, 1)));
          const full = levenshtein(q, name);
          const dist = Math.min(d, full);
          if (dist <= allowedTypos(q)) score = 40 - dist * 10;
        }
        if (name !== normalize(s.name)) score -= 1; // prefer canonical name on ties
        best = Math.max(best, score);
      }
      if (best > 0) hits.push({ suburb: s, score: best });
    }
    return hits.sort((a, b) => b.score - a.score || a.suburb.name.localeCompare(b.suburb.name)).slice(0, opts.limit ?? 10);
  }
}
