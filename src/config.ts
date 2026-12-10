export interface Config {
  port: number;
  host: string;
  corsOrigin: string;
  /** Identify your deployment to OSM services, e.g. "my-driving-app/1.0 (+https://example.org)". Required by Nominatim's policy. */
  userAgent: string;
  nominatimUrl: string;
  overpassUrl: string;
  /** Min ms between Nominatim calls (policy: >= 1000 for the public instance). */
  nominatimIntervalMs: number;
  cacheTtlMs: number;
  upstreamTimeoutMs: number;
  /** Radius searched around each suburb centre when scanning an area. */
  suburbRadiusKm: number;
  /** Optional JSON file of schools registered on your platform (bookable). */
  partnerSchoolsFile?: string;
  /** Allow falling back to Nominatim for places not in the curated dataset. */
  enableGeocoderFallback: boolean;
}

const num = (v: string | undefined, d: number) => (v !== undefined && v !== '' && !Number.isNaN(Number(v)) ? Number(v) : d);

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    port: num(env.PORT, 3000),
    host: env.HOST ?? '0.0.0.0',
    corsOrigin: env.CORS_ORIGIN ?? '*',
    userAgent: env.OSM_USER_AGENT ?? 'za-suburbs-api/0.1 (+https://github.com/Tylerking406/za-suburbs-api)',
    nominatimUrl: env.NOMINATIM_URL ?? 'https://nominatim.openstreetmap.org',
    overpassUrl: env.OVERPASS_URL ?? 'https://overpass-api.de/api/interpreter',
    nominatimIntervalMs: num(env.NOMINATIM_INTERVAL_MS, 1100),
    cacheTtlMs: num(env.CACHE_TTL_MS, 6 * 60 * 60 * 1000),
    upstreamTimeoutMs: num(env.UPSTREAM_TIMEOUT_MS, 30_000),
    suburbRadiusKm: num(env.SUBURB_RADIUS_KM, 2),
    partnerSchoolsFile: env.PARTNER_SCHOOLS_FILE || undefined,
    enableGeocoderFallback: env.ENABLE_GEOCODER_FALLBACK !== 'false',
  };
}
