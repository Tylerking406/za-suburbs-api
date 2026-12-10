/**
 * Pulls suburb/neighbourhood names + coordinates for a municipality from OpenStreetMap (Overpass)
 * and prints a starter JSON you can curate into data/places/<province>.json.
 * Grouping suburbs into areas (e.g. Rugby -> Milnerton) is a human/local-knowledge step.
 *
 *   npm run import-suburbs -- "City of Cape Town" > /tmp/cpt.json
 *   npm run import-suburbs -- "eThekwini Metropolitan Municipality"
 *
 * Please set OSM_USER_AGENT to identify yourself and be gentle with the public Overpass server.
 */
import { loadConfig } from '../src/config.js';
import { OverpassClient } from '../src/osm/overpass.js';

const areaName = process.argv[2];
if (!areaName) {
  console.error('Usage: npm run import-suburbs -- "<OSM administrative area name>"');
  process.exit(1);
}

const cfg = loadConfig();
const client = new OverpassClient({
  url: cfg.overpassUrl,
  userAgent: cfg.userAgent,
  cacheTtlMs: 0,
  timeoutMs: 120_000,
});

const escaped = areaName.replace(/"/g, '\\"');
const ql = `[out:json][timeout:90];
area["name"="${escaped}"]["boundary"="administrative"]->.a;
node["place"~"^(suburb|neighbourhood|quarter)$"](area.a);
out tags;`;

const elements = await client.query(ql);
const suburbs = elements
  .filter((e) => e.tags?.name && e.lat !== undefined)
  .map((e) => ({
    name: e.tags!.name,
    lat: Number(e.lat!.toFixed(4)),
    lon: Number(e.lon!.toFixed(4)),
    ...(e.tags!.alt_name ? { aliases: e.tags!.alt_name.split(';').map((s) => s.trim()) } : {}),
    osm: `node/${e.id}`,
    _place: e.tags!.place,
    _isIn: e.tags!.is_in ?? e.tags!['is_in:suburb'] ?? undefined,
  }))
  .sort((a, b) => a.name.localeCompare(b.name));

console.error(`Found ${suburbs.length} places in "${areaName}". Group them into areas, then drop the _ fields.`);
console.log(JSON.stringify({ areas: [{ name: 'UNASSIGNED', suburbs }] }, null, 2));
