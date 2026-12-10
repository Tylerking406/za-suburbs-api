import type { LatLon } from '../lib/geo.js';

export interface DrivingSchool {
  /** "osm:node/123" or "partner:<id>" */
  id: string;
  source: 'osm' | 'partner';
  name: string;
  lat: number;
  lon: number;
  address?: string;
  phone?: string;
  website?: string;
  email?: string;
  openingHours?: string;
  /** Raw addr:suburb from OSM, used to place the school in a suburb. */
  addrSuburb?: string;
  suburb?: { id: string; name: string };
  area?: { id: string; name: string };
  distanceKm?: number;
  /** True for schools registered on your platform that can take bookings. */
  bookable: boolean;
  bookingUrl?: string;
  /** e.g. ["Code 8", "Code 10", "K53 test prep"] */
  services?: string[];
  osmUrl?: string;
  /** For partner schools that are also on OSM — used to de-duplicate. */
  osmId?: string;
}

export interface SearchContext {
  /** Centres to search around (one per suburb in the area, or the user's point). */
  points: LatLon[];
  radiusKm: number;
  /** Suburbs covered by this search; partner schools tagged with one of these always match. */
  suburbIds: Set<string>;
}

/** A source of driving schools. Implement this to plug in your own database. */
export interface SchoolProvider {
  readonly name: string;
  find(ctx: SearchContext): Promise<DrivingSchool[]>;
}
