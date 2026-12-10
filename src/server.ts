import { fileURLToPath } from 'node:url';
import { buildApp } from './app.js';
import { loadConfig } from './config.js';
import { NominatimClient } from './osm/nominatim.js';
import { OverpassClient } from './osm/overpass.js';
import { PlaceRepository } from './places/repository.js';
import { LocationResolver } from './places/resolver.js';
import { OsmDrivingSchoolProvider } from './schools/osmProvider.js';
import { StaticPartnerProvider } from './schools/partnerProvider.js';
import { DrivingSchoolService } from './schools/service.js';
import type { SchoolProvider } from './schools/types.js';

const config = loadConfig();
const dataDir = fileURLToPath(new URL('../data/places', import.meta.url));

const repo = PlaceRepository.loadFromDir(dataDir);
const geocoder = new NominatimClient({
  baseUrl: config.nominatimUrl,
  userAgent: config.userAgent,
  minIntervalMs: config.nominatimIntervalMs,
  cacheTtlMs: config.cacheTtlMs,
  timeoutMs: config.upstreamTimeoutMs,
});
const overpass = new OverpassClient({
  url: config.overpassUrl,
  userAgent: config.userAgent,
  cacheTtlMs: config.cacheTtlMs,
  timeoutMs: config.upstreamTimeoutMs,
});
const resolver = new LocationResolver(repo, geocoder, { enableGeocoderFallback: config.enableGeocoderFallback });

const providers: SchoolProvider[] = [new OsmDrivingSchoolProvider(overpass)];
if (config.partnerSchoolsFile) providers.push(StaticPartnerProvider.fromFile(config.partnerSchoolsFile));

const schools = new DrivingSchoolService(repo, resolver, providers, { suburbRadiusKm: config.suburbRadiusKm });
const app = await buildApp({ repo, resolver, schools, corsOrigin: config.corsOrigin, logger: true });

await app.listen({ port: config.port, host: config.host });
