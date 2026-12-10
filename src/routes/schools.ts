import type { FastifyInstance } from 'fastify';
import type { PlaceRepository } from '../places/repository.js';
import type { DrivingSchoolService, SchoolSearchInput } from '../schools/service.js';
import { locationView } from './serializers.js';

export function schoolRoutes(app: FastifyInstance, repo: PlaceRepository, service: DrivingSchoolService) {
  app.get<{ Querystring: SchoolSearchInput }>(
    '/v1/driving-schools',
    {
      schema: {
        querystring: {
          type: 'object',
          properties: {
            q: { type: 'string', minLength: 2, maxLength: 200 },
            lat: { type: 'number', minimum: -90, maximum: 90 },
            lon: { type: 'number', minimum: -180, maximum: 180 },
            scope: { type: 'string', enum: ['area', 'suburb', 'radius'], default: 'area' },
            radiusKm: { type: 'number', exclusiveMinimum: 0, maximum: 25 },
            limit: { type: 'integer', minimum: 1, maximum: 200, default: 50 },
          },
        },
      },
    },
    async (req) => {
      const r = await service.search(req.query);
      return {
        data: r.results,
        meta: {
          location: locationView(repo, r.location),
          scope: r.scope,
          searchedSuburbs: r.searchedSuburbs,
          radiusKm: r.radiusKm,
          count: r.count,
          warnings: r.warnings,
          attribution: 'Data © OpenStreetMap contributors, ODbL. https://www.openstreetmap.org/copyright',
        },
      };
    },
  );
}
