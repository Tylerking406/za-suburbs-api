import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import type { FastifyInstance } from 'fastify';
import { buildApp } from '../src/app.js';
import { LocationResolver } from '../src/places/resolver.js';
import { DrivingSchoolService } from '../src/schools/service.js';
import { FakeGeocoder, loadRepo } from './helpers.js';

let app: FastifyInstance;

beforeAll(async () => {
  const repo = loadRepo();
  const resolver = new LocationResolver(repo, new FakeGeocoder());
  const schools = new DrivingSchoolService(
    repo,
    resolver,
    [{ name: 'fake', find: async () => [{ id: 'x', source: 'osm', name: 'Fake School', lat: -33.879, lon: 18.504, bookable: false }] }],
    { suburbRadiusKm: 2 },
  );
  app = await buildApp({ repo, resolver, schools });
});
afterAll(() => app.close());

const get = async (url: string) => {
  const res = await app.inject({ method: 'GET', url });
  return { status: res.statusCode, body: res.json() };
};

describe('HTTP API', () => {
  it('GET /health', async () => {
    const r = await get('/health');
    expect(r.status).toBe(200);
    expect(r.body.suburbs).toBeGreaterThan(0);
  });

  it('GET /v1/provinces', async () => {
    const r = await get('/v1/provinces');
    expect(r.body.data.map((p: { name: string }) => p.name)).toContain('Western Cape');
  });

  it('GET /v1/areas/cape-town/milnerton lists Rugby and Sanddrift', async () => {
    const r = await get('/v1/areas/cape-town/milnerton');
    const names = r.body.data.suburbs.map((s: { name: string }) => s.name);
    expect(names).toEqual(expect.arrayContaining(['Rugby', 'Sanddrift']));
  });

  it('GET /v1/suburbs/cape-town/rugby includes neighbours', async () => {
    const r = await get('/v1/suburbs/cape-town/rugby');
    expect(r.body.data.area.name).toBe('Milnerton');
    expect(r.body.data.neighbouringSuburbs.map((s: { name: string }) => s.name)).toContain('Sanddrift');
  });

  it('GET /v1/suburbs?q=sand autocompletes', async () => {
    const r = await get('/v1/suburbs?q=sand');
    expect(r.body.data[0].name).toMatch(/^Sand/);
  });

  it('GET /v1/locate?q=rugby cape town', async () => {
    const r = await get('/v1/locate?q=' + encodeURIComponent('rugby cape town'));
    expect(r.body.data.suburb.name).toBe('Rugby');
    expect(r.body.data.area.name).toBe('Milnerton');
  });

  it('GET /v1/driving-schools?q=Rugby', async () => {
    const r = await get('/v1/driving-schools?q=Rugby');
    expect(r.status).toBe(200);
    expect(r.body.data[0]).toMatchObject({ name: 'Fake School', suburb: { name: 'Sanddrift' }, area: { name: 'Milnerton' } });
    expect(r.body.meta.attribution).toContain('OpenStreetMap');
  });

  it('validates query params', async () => {
    expect((await get('/v1/driving-schools?q=Rugby&scope=galaxy')).status).toBe(400);
    expect((await get('/v1/driving-schools')).status).toBe(400);
    expect((await get('/v1/suburbs/cape-town/nowhere')).status).toBe(404);
  });
});
