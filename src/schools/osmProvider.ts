import { aroundQuery, elementPosition, type OsmElement, type OverpassClient } from '../osm/overpass.js';
import type { DrivingSchool, SchoolProvider, SearchContext } from './types.js';

/** Driving schools mapped in OpenStreetMap (amenity=driving_school). */
export class OsmDrivingSchoolProvider implements SchoolProvider {
  readonly name = 'openstreetmap';

  constructor(private readonly overpass: OverpassClient) {}

  async find(ctx: SearchContext): Promise<DrivingSchool[]> {
    if (!ctx.points.length) return [];
    const ql = aroundQuery('["amenity"="driving_school"]', ctx.points, ctx.radiusKm * 1000);
    const elements = await this.overpass.query(ql);
    return elements.map(toSchool).filter((s): s is DrivingSchool => s !== null);
  }
}

export function toSchool(el: OsmElement): DrivingSchool | null {
  const pos = elementPosition(el);
  if (!pos) return null;
  const t = el.tags ?? {};
  const street = [t['addr:housenumber'], t['addr:street']].filter(Boolean).join(' ');
  const address = [street, t['addr:suburb'], t['addr:city'], t['addr:postcode']].filter(Boolean).join(', ');
  return {
    id: `osm:${el.type}/${el.id}`,
    source: 'osm',
    name: t.name ?? t.brand ?? 'Unnamed driving school',
    lat: pos.lat,
    lon: pos.lon,
    address: address || undefined,
    phone: t.phone ?? t['contact:phone'],
    website: t.website ?? t['contact:website'],
    email: t.email ?? t['contact:email'],
    openingHours: t.opening_hours,
    addrSuburb: t['addr:suburb'],
    bookable: false,
    osmUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
  };
}
