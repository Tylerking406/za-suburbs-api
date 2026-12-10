import { describe, expect, it } from 'vitest';
import { LocationResolver } from '../src/places/resolver.js';
import { FakeGeocoder, loadRepo } from './helpers.js';

const repo = loadRepo();

describe('LocationResolver.resolveText', () => {
  const resolver = new LocationResolver(repo, new FakeGeocoder());

  it.each([
    ['Rugby, Cape Town', 'cape-town/rugby'],
    ['rugby cape town', 'cape-town/rugby'],
    ["I'm from Rugby", 'cape-town/rugby'],
    ['Sanddrift', 'cape-town/sanddrift'],
    ['sandrift', 'cape-town/sanddrift'], // alias
    ['Sanddrfit, Cape Town', 'cape-town/sanddrift'], // typo
    ['Milnerton Ridge', 'cape-town/milnerton-ridge'], // longer name beats "Milnerton"
    ['tableview', 'cape-town/table-view'],
    ['Bo-Kaap', 'cape-town/bo-kaap'],
    ['Diepkloof, Soweto', 'johannesburg/diepkloof'],
    ['Sandton, Joburg', 'johannesburg/sandton-central'],
  ])('%s -> %s', async (q, id) => {
    const loc = await resolver.resolveText(q);
    expect(loc?.suburb?.id).toBe(id);
    expect(loc?.source).toBe('dataset');
  });

  it('Rugby and Sanddrift are both in the Milnerton area', async () => {
    const rugby = await resolver.resolveText('Rugby, Cape Town');
    const sanddrift = await resolver.resolveText('Sanddrift');
    expect(rugby?.area?.id).toBe('cape-town/milnerton');
    expect(sanddrift?.area?.id).toBe('cape-town/milnerton');
    expect(rugby?.city?.name).toBe('Cape Town');
    expect(rugby?.province?.name).toBe('Western Cape');
  });

  it('city on its own resolves to city level without a suburb', async () => {
    const loc = await resolver.resolveText('Cape Town');
    expect(loc?.city?.id).toBe('cape-town');
    expect(loc?.suburb).toBeUndefined();
  });

  it('street + city goes to the geocoder instead of stopping at city level', async () => {
    const geo = new FakeGeocoder({
      'koeberg road, maitland, cape town': { lat: -33.9055, lon: 18.4875, displayName: 'Koeberg Road, Brooklyn' },
    });
    const loc = await new LocationResolver(repo, geo).resolveText('Koeberg Road, Maitland, Cape Town');
    expect(geo.calls).toHaveLength(1);
    expect(loc?.source).toBe('geocoder');
    expect(loc?.suburb?.id).toBe('cape-town/brooklyn');
  });

  it('street + city falls back to city level when the geocoder finds nothing', async () => {
    const loc = await new LocationResolver(repo, new FakeGeocoder()).resolveText('Nowhere Lane, Cape Town');
    expect(loc?.city?.id).toBe('cape-town');
    expect(loc?.suburb).toBeUndefined();
  });

  it('"Cape Town, Western Cape" is still city level without calling the geocoder', async () => {
    const geo = new FakeGeocoder();
    const loc = await new LocationResolver(repo, geo).resolveText('Cape Town, Western Cape');
    expect(loc?.city?.id).toBe('cape-town');
    expect(geo.calls).toHaveLength(0);
  });

  it('area name on its own resolves to the area', async () => {
    const loc = await resolver.resolveText('Blouberg');
    expect(loc?.area?.id).toBe('cape-town/blaauwberg');
  });

  it('falls back to the geocoder and snaps to the nearest known suburb', async () => {
    const geo = new FakeGeocoder({
      'koeberg road, maitland': { lat: -33.8925, lon: 18.4935, displayName: 'Koeberg Road, Rugby, Cape Town' },
    });
    const r = new LocationResolver(repo, geo);
    const loc = await r.resolveText('Koeberg Road, Maitland');
    expect(geo.calls).toHaveLength(1);
    expect(loc?.source).toBe('geocoder');
    expect(loc?.suburb?.id).toBe('cape-town/rugby');
    expect(loc?.area?.id).toBe('cape-town/milnerton');
  });

  it('returns a location without suburb when geocoded place is outside the dataset', async () => {
    const geo = new FakeGeocoder({ 'umhlanga': { lat: -29.7275, lon: 31.0849, displayName: 'Umhlanga, Durban' } });
    const loc = await new LocationResolver(repo, geo).resolveText('Umhlanga');
    expect(loc?.lat).toBeCloseTo(-29.7275);
    expect(loc?.suburb).toBeUndefined();
  });

  it('returns null when nothing matches', async () => {
    expect(await resolver.resolveText('Atlantis on Mars')).toBeNull();
  });
});

describe('LocationResolver.resolveCoordinates', () => {
  it('snaps coordinates to the nearest suburb', async () => {
    const loc = await new LocationResolver(repo).resolveCoordinates({ lat: -33.8795, lon: 18.5045 });
    expect(loc.suburb?.id).toBe('cape-town/sanddrift');
    expect(loc.area?.name).toBe('Milnerton');
  });
});

describe('PlaceRepository.searchSuburbs', () => {
  it('autocompletes by prefix', () => {
    const names = repo.searchSuburbs('miln').map((h) => h.suburb.name);
    expect(names).toEqual(expect.arrayContaining(['Milnerton', 'Milnerton Ridge']));
  });
  it('filters by area', () => {
    const hits = repo.searchSuburbs('s', { areaId: 'cape-town/milnerton' });
    expect(hits.every((h) => h.suburb.areaId === 'cape-town/milnerton')).toBe(true);
  });
});
