import cors from '@fastify/cors';
import Fastify, { type FastifyInstance } from 'fastify';
import { HttpError, UpstreamError } from './lib/errors.js';
import type { PlaceRepository } from './places/repository.js';
import type { LocationResolver } from './places/resolver.js';
import { placeRoutes } from './routes/places.js';
import { schoolRoutes } from './routes/schools.js';
import type { DrivingSchoolService } from './schools/service.js';

export interface AppDeps {
  repo: PlaceRepository;
  resolver: LocationResolver;
  schools: DrivingSchoolService;
  corsOrigin?: string;
  logger?: boolean;
}

export async function buildApp(deps: AppDeps): Promise<FastifyInstance> {
  const app = Fastify({ logger: deps.logger ?? false });
  await app.register(cors, { origin: deps.corsOrigin ?? '*' });

  app.setErrorHandler((err, _req, reply) => {
    if (err instanceof HttpError) {
      return reply.status(err.statusCode).send({ error: err.message, details: err.details ?? null });
    }
    if (err instanceof UpstreamError) {
      app.log.warn(err);
      return reply.status(502).send({ error: 'Upstream map service unavailable', details: err.message });
    }
    const e = err as { validation?: unknown; statusCode?: number; message: string };
    if (e.validation) return reply.status(400).send({ error: e.message, details: e.validation });
    app.log.error(err);
    return reply.status(e.statusCode ?? 500).send({ error: 'Internal server error' });
  });

  app.get('/health', async () => ({
    status: 'ok',
    suburbs: deps.repo.listSuburbs().length,
    areas: deps.repo.listAreas().length,
  }));

  placeRoutes(app, deps.repo, deps.resolver);
  schoolRoutes(app, deps.repo, deps.schools);
  return app;
}
