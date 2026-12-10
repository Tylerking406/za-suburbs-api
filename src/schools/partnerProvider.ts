import { readFileSync } from 'node:fs';
import { haversineKm } from '../lib/geo.js';
import type { DrivingSchool, SchoolProvider, SearchContext } from './types.js';

/** A school registered on your platform. See data/partner-schools.example.json. */
export interface PartnerSchoolRecord {
  id: string;
  name: string;
  lat: number;
  lon: number;
  /** e.g. "cape-town/sanddrift" — ties the school to a suburb even if it sits just outside it. */
  suburbId?: string;
  /** Extra suburbs the school serves (pick-ups etc.). */
  servesSuburbIds?: string[];
  address?: string;
  phone?: string;
  website?: string;
  email?: string;
  bookingUrl?: string;
  services?: string[];
  /** e.g. "node/123456" if the school is also on OpenStreetMap. */
  osmId?: string;
}

/**
 * Reads partner schools from a JSON file. In production, replace this with a provider that
 * queries your own database — just implement SchoolProvider.
 */
export class StaticPartnerProvider implements SchoolProvider {
  readonly name = 'partner';

  constructor(private readonly records: PartnerSchoolRecord[]) {}

  static fromFile(path: string): StaticPartnerProvider {
    return new StaticPartnerProvider(JSON.parse(readFileSync(path, 'utf8')) as PartnerSchoolRecord[]);
  }

  async find(ctx: SearchContext): Promise<DrivingSchool[]> {
    return this.records
      .filter(
        (r) =>
          (r.suburbId && ctx.suburbIds.has(r.suburbId)) ||
          r.servesSuburbIds?.some((id) => ctx.suburbIds.has(id)) ||
          ctx.points.some((p) => haversineKm(p, r) <= ctx.radiusKm),
      )
      .map((r) => ({
        id: `partner:${r.id}`,
        source: 'partner' as const,
        name: r.name,
        lat: r.lat,
        lon: r.lon,
        address: r.address,
        phone: r.phone,
        website: r.website,
        email: r.email,
        bookable: true,
        bookingUrl: r.bookingUrl,
        services: r.services,
        osmId: r.osmId ? `osm:${r.osmId}` : undefined,
        suburb: r.suburbId ? { id: r.suburbId, name: '' } : undefined,
      }));
  }
}
