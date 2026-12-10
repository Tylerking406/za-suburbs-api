import { HttpError } from '../lib/errors.js';
import { haversineKm, round, type LatLon } from '../lib/geo.js';
import { normalize } from '../lib/text.js';
import type { PlaceRepository } from '../places/repository.js';
import type { LocationResolver, ResolvedLocation } from '../places/resolver.js';
import type { Suburb } from '../places/types.js';
import type { DrivingSchool, SchoolProvider } from './types.js';

export type SearchScope = 'area' | 'suburb' | 'radius';

export interface SchoolSearchInput {
  q?: string;
  lat?: number;
  lon?: number;
  /** area (default): whole area, e.g. all of Milnerton. suburb: just that suburb. radius: plain distance search. */
  scope?: SearchScope;
  radiusKm?: number;
  limit?: number;
}

export interface SchoolSearchResult {
  location: ResolvedLocation;
  scope: SearchScope;
  searchedSuburbs: { id: string; name: string }[];
  radiusKm: number;
  count: number;
  results: DrivingSchool[];
  warnings: string[];
}

export class DrivingSchoolService {
  constructor(
    private readonly repo: PlaceRepository,
    private readonly resolver: LocationResolver,
    private readonly providers: SchoolProvider[],
    private readonly opts: { suburbRadiusKm: number; defaultRadiusKm?: number },
  ) {}

  async search(input: SchoolSearchInput): Promise<SchoolSearchResult> {
    const location = await this.locate(input);
    let scope: SearchScope = input.scope ?? 'area';

    let suburbs: Suburb[] = [];
    if (scope === 'area' && location.area) suburbs = this.repo.suburbsInArea(location.area.id);
    else if (scope === 'suburb' && location.suburb) suburbs = [location.suburb];
    else if (scope !== 'radius' && !location.suburb && !location.area) {
      if (location.city) {
        throw new HttpError(422, `"${location.city.name}" is a whole city — please give a suburb.`, {
          areas: this.repo.listAreas(location.city.id).map((a) => ({ id: a.id, name: a.name })),
        });
      }
      scope = 'radius'; // unknown suburb: fall back to distance around the geocoded point
    }
    if (scope === 'suburb' && !location.suburb && location.area) suburbs = this.repo.suburbsInArea(location.area.id);

    const radiusKm = input.radiusKm ?? (suburbs.length ? this.opts.suburbRadiusKm : (this.opts.defaultRadiusKm ?? 5));
    const points: LatLon[] = suburbs.length ? suburbs : [location];
    const ctx = { points, radiusKm, suburbIds: new Set(suburbs.map((s) => s.id)) };

    const warnings: string[] = [];
    const settled = await Promise.allSettled(this.providers.map((p) => p.find(ctx)));
    const found: DrivingSchool[] = [];
    settled.forEach((r, i) => {
      if (r.status === 'fulfilled') found.push(...r.value);
      else warnings.push(`${this.providers[i].name} unavailable: ${(r.reason as Error).message}`);
    });
    if (warnings.length === this.providers.length && this.providers.length) {
      throw new HttpError(502, 'All school providers failed', { warnings });
    }

    const results = dedupe(found)
      .map((s) => this.annotate(s, location, location.city?.id))
      .sort((a, b) => Number(b.bookable) - Number(a.bookable) || (a.distanceKm ?? 0) - (b.distanceKm ?? 0))
      .slice(0, input.limit ?? 50);

    return {
      location,
      scope,
      searchedSuburbs: suburbs.map((s) => ({ id: s.id, name: s.name })),
      radiusKm,
      count: results.length,
      results,
      warnings,
    };
  }

  private async locate(input: SchoolSearchInput): Promise<ResolvedLocation> {
    if (input.q) {
      const loc = await this.resolver.resolveText(input.q);
      if (!loc) throw new HttpError(404, `Could not find a South African place matching "${input.q}"`);
      return loc;
    }
    if (input.lat !== undefined && input.lon !== undefined) {
      return this.resolver.resolveCoordinates({ lat: input.lat, lon: input.lon });
    }
    throw new HttpError(400, 'Provide either q (e.g. "Rugby, Cape Town") or lat & lon');
  }

  /** Attach suburb/area and distance from the user. */
  private annotate(school: DrivingSchool, from: LatLon, cityId?: string): DrivingSchool {
    let suburb: Suburb | undefined;
    if (school.suburb?.id) suburb = this.repo.getSuburb(school.suburb.id);
    if (!suburb && school.addrSuburb) suburb = this.repo.findSuburbByName(school.addrSuburb, cityId);
    if (!suburb) suburb = this.repo.nearestSuburb(school, 3)?.suburb;
    const area = suburb ? this.repo.getArea(suburb.areaId) : undefined;
    const { addrSuburb: _drop, ...rest } = school;
    return {
      ...rest,
      suburb: suburb ? { id: suburb.id, name: suburb.name } : undefined,
      area: area ? { id: area.id, name: area.name } : undefined,
      distanceKm: round(haversineKm(from, school)),
    };
  }
}

/** Partner listings win over the same school from OSM; also merges same-name schools <150 m apart. */
function dedupe(schools: DrivingSchool[]): DrivingSchool[] {
  const out: DrivingSchool[] = [];
  const seen = new Set<string>();
  const partnerOsmIds = new Set(schools.filter((s) => s.source === 'partner' && s.osmId).map((s) => s.osmId!));
  const ordered = [...schools].sort((a, b) => Number(b.source === 'partner') - Number(a.source === 'partner'));
  for (const s of ordered) {
    if (seen.has(s.id) || partnerOsmIds.has(s.id)) continue;
    const dup = out.find((o) => normalize(o.name) === normalize(s.name) && haversineKm(o, s) < 0.15);
    if (dup) continue;
    seen.add(s.id);
    out.push(s);
  }
  return out;
}
