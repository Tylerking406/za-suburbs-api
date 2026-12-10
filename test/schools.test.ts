import { describe, expect, it } from 'vitest';
import { LocationResolver } from '../src/places/resolver.js';
import { aroundQuery, type OverpassClient, type OsmElement } from '../src/osm/overpass.js';
import { OsmDrivingSchoolProvider, toSchool } from '../src/schools/osmProvider.js';
import { StaticPartnerProvider } from '../src/schools/partnerProvider.js';
import { DrivingSchoolService } from '../src/schools/service.js';
import type { SchoolProvider } from '../src/schools/types.js';
import { FakeGeocoder, loadRepo } from './helpers.js';

const repo = loadRepo();

const osmElements: OsmElement[] = [
  // In Sanddrift, tagged with addr:suburb
  { type: 'node', id: 1, lat: -33.8792, lon: 18.5038, tags: { amenity: 'driving_school', name: 'Sanddrift Driving School', 'addr:suburb': 'Sanddrift', phone: '+27 21 000 0001' } },
  // In Century City, no suburb tag -> nearest centroid
  { type: 'way', id: 2, center: { lat: -33.8898, lon: 18.5112 }, tags: { amenity: 'driving_school', name: 'Century Drive' } },
  // Duplicate of partner school below
  { type: 'node', id: 3, lat: -33.8785, lon: 18.5051, tags: { amenity: 'driving_school', name: 'Partner Academy' } },
];

class FakeOverpass {
  queries: string[] = [];
  async query(ql: string) {
    this.queries.push(ql);
    return osmElements;
  }
}

function makeService(providers?: SchoolProvider[]) {
  const overpass = new FakeOverpass();
  const resolver = new LocationResolver(repo, new FakeGeocoder());
  const partner = new StaticPartnerProvider([
    { id: 'p1', name: 'Partner Academy', lat: -33.8785, lon: 18.5050, suburbId: 'cape-town/sanddrift', osmId: 'node/3', bookingUrl: 'https://x/book/p1' },
    { id: 'p2', name: 'Far Away School', lat: -26.2, lon: 28.0 },
  ]);
  const service = new DrivingSchoolService(
    repo,
    resolver,
    providers ?? [new OsmDrivingSchoolProvider(overpass as unknown as OverpassClient), partner],
    { suburbRadiusKm: 2 },
  );
  return { service, overpass };
}

describe('DrivingSchoolService', () => {
  it('user in Rugby sees schools across the whole Milnerton area, incl. Sanddrift', async () => {
    const { service, overpass } = makeService();
    const r = await service.search({ q: 'Rugby, Cape Town' });

    expect(r.location.suburb?.name).toBe('Rugby');
    expect(r.scope).toBe('area');
    expect(r.searchedSuburbs.map((s) => s.name)).toEqual(expect.arrayContaining(['Rugby', 'Sanddrift', 'Milnerton']));
    // one Overpass call covering every suburb centre in the area
    expect(overpass.queries).toHaveLength(1);
    expect(overpass.queries[0].match(/around:/g)).toHaveLength(r.searchedSuburbs.length);

    const sanddrift = r.results.find((s) => s.name === 'Sanddrift Driving School')!;
    expect(sanddrift.suburb?.id).toBe('cape-town/sanddrift');
    expect(sanddrift.area?.name).toBe('Milnerton');
    expect(sanddrift.distanceKm).toBeGreaterThan(0);

    expect(r.results.find((s) => s.name === 'Century Drive')?.suburb?.id).toBe('cape-town/century-city');
  });

  it('bookable partner schools come first and replace their OSM duplicate', async () => {
    const { service } = makeService();
    const r = await service.search({ q: 'Rugby' });
    expect(r.results[0]).toMatchObject({ source: 'partner', name: 'Partner Academy', bookable: true });
    expect(r.results.filter((s) => s.name === 'Partner Academy')).toHaveLength(1);
    expect(r.results.some((s) => s.name === 'Far Away School')).toBe(false);
  });

  it('scope=suburb only searches the one suburb', async () => {
    const { service, overpass } = makeService();
    const r = await service.search({ q: 'Rugby', scope: 'suburb' });
    expect(r.searchedSuburbs).toEqual([{ id: 'cape-town/rugby', name: 'Rugby' }]);
    expect(overpass.queries[0].match(/around:/g)).toHaveLength(1);
  });

  it('asks for a suburb when only a city is given', async () => {
    const { service } = makeService();
    await expect(service.search({ q: 'Cape Town' })).rejects.toMatchObject({ statusCode: 422 });
  });

  it('keeps working (with a warning) if one provider fails', async () => {
    const failing: SchoolProvider = { name: 'openstreetmap', find: async () => { throw new Error('timeout'); } };
    const partner = new StaticPartnerProvider([{ id: 'p1', name: 'Partner', lat: -33.879, lon: 18.504, suburbId: 'cape-town/sanddrift' }]);
    const { service } = makeService([failing, partner]);
    const r = await service.search({ q: 'Rugby' });
    expect(r.results).toHaveLength(1);
    expect(r.warnings[0]).toContain('openstreetmap unavailable');
  });

  it('rejects requests without a location', async () => {
    const { service } = makeService();
    await expect(service.search({})).rejects.toMatchObject({ statusCode: 400 });
  });
});

describe('OSM mapping', () => {
  it('builds an around query per point', () => {
    const ql = aroundQuery('["amenity"="driving_school"]', [{ lat: -33.1, lon: 18.1 }, { lat: -33.2, lon: 18.2 }], 2000);
    expect(ql).toContain('around:2000,-33.100000,18.100000');
    expect(ql).toContain('out center tags');
  });

  it('maps tags to a school', () => {
    const s = toSchool({
      type: 'node',
      id: 9,
      lat: -33.9,
      lon: 18.5,
      tags: { name: 'A', 'addr:housenumber': '12', 'addr:street': 'Koeberg Rd', 'addr:suburb': 'Rugby', 'contact:phone': '021' },
    })!;
    expect(s).toMatchObject({ id: 'osm:node/9', address: '12 Koeberg Rd, Rugby', phone: '021', bookable: false });
    expect(s.osmUrl).toBe('https://www.openstreetmap.org/node/9');
  });
});
