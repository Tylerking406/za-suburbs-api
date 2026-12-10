import type { FastifyInstance } from 'fastify';
import { HttpError } from '../lib/errors.js';
import type { PlaceRepository } from '../places/repository.js';
import type { LocationResolver } from '../places/resolver.js';
import { areaView, locationView, suburbView } from './serializers.js';

export function placeRoutes(app: FastifyInstance, repo: PlaceRepository, resolver: LocationResolver) {
  app.get('/v1/provinces', async () => ({
    data: repo.listProvinces().map((p) => ({ ...p, cities: repo.listCities(p.id).length })),
  }));

  app.get<{ Querystring: { province?: string } }>(
    '/v1/cities',
    { schema: { querystring: { type: 'object', properties: { province: { type: 'string' } } } } },
    async (req) => ({
      data: repo.listCities(req.query.province).map((c) => ({ ...c, areas: repo.listAreas(c.id).length })),
    }),
  );

  app.get<{ Querystring: { city?: string } }>(
    '/v1/areas',
    { schema: { querystring: { type: 'object', properties: { city: { type: 'string' } } } } },
    async (req) => ({ data: repo.listAreas(req.query.city).map((a) => areaView(repo, a)) }),
  );

  app.get<{ Params: { city: string; area: string } }>('/v1/areas/:city/:area', async (req) => {
    const area = repo.getArea(`${req.params.city}/${req.params.area}`);
    if (!area) throw new HttpError(404, 'Area not found');
    return { data: areaView(repo, area) };
  });

  app.get<{ Querystring: { q?: string; city?: string; area?: string; limit?: number } }>(
    '/v1/suburbs',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            q: { type: 'string', maxLength: 100 },
            city: { type: 'string' },
            area: { type: 'string' },
            limit: { type: 'integer', minimum: 1, maximum: 100, default: 20 },
          },
        },
      },
    },
    async (req) => {
      const { q, city, area, limit } = req.query;
      if (q) {
        return {
          data: repo
            .searchSuburbs(q, { cityId: city, areaId: area, limit })
            .map((h) => ({ ...suburbView(repo, h.suburb), score: Math.round(h.score) })),
        };
      }
      return { data: repo.listSuburbs({ cityId: city, areaId: area }).slice(0, limit).map((s) => suburbView(repo, s)) };
    },
  );

  app.get<{ Params: { city: string; suburb: string } }>('/v1/suburbs/:city/:suburb', async (req) => {
    const s = repo.getSuburb(`${req.params.city}/${req.params.suburb}`);
    if (!s) throw new HttpError(404, 'Suburb not found');
    return {
      data: {
        ...suburbView(repo, s),
        neighbouringSuburbs: repo
          .suburbsInArea(s.areaId)
          .filter((x) => x.id !== s.id)
          .map((x) => ({ id: x.id, name: x.name })),
      },
    };
  });

  app.get<{ Querystring: { q?: string; lat?: number; lon?: number } }>(
    '/v1/locate',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            q: { type: 'string', minLength: 2, maxLength: 200 },
            lat: { type: 'number', minimum: -90, maximum: 90 },
            lon: { type: 'number', minimum: -180, maximum: 180 },
          },
        },
      },
    },
    async (req) => {
      const { q, lat, lon } = req.query;
      if (q) {
        const loc = await resolver.resolveText(q);
        if (!loc) throw new HttpError(404, `Could not find a South African place matching "${q}"`);
        return { data: locationView(repo, loc) };
      }
      if (lat !== undefined && lon !== undefined) {
        return { data: locationView(repo, await resolver.resolveCoordinates({ lat, lon })) };
      }
      throw new HttpError(400, 'Provide either q or lat & lon');
    },
  );
}
