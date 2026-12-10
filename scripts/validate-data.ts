/**
 * Validates data/places/*.json: schema, unique ids, coordinates inside South Africa,
 * and warns when a suburb is far from the rest of its area (likely a typo in lat/lon).
 *   npm run validate-data
 */
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { haversineKm, isInSouthAfrica } from '../src/lib/geo.js';
import { PlaceRepository } from '../src/places/repository.js';
import type { RawProvinceFile } from '../src/places/types.js';

const dir = fileURLToPath(new URL('../data/places', import.meta.url));
const errors: string[] = [];
const warnings: string[] = [];

const files = readdirSync(dir).filter((f) => f.endsWith('.json'));
for (const f of files) {
  let data: RawProvinceFile;
  try {
    data = JSON.parse(readFileSync(join(dir, f), 'utf8'));
  } catch (e) {
    errors.push(`${f}: invalid JSON (${(e as Error).message})`);
    continue;
  }
  if (!data.province?.name || !data.province?.code) errors.push(`${f}: province.name and province.code are required`);
  for (const c of data.cities ?? []) {
    for (const a of c.areas ?? []) {
      if (!a.suburbs?.length) errors.push(`${f}: area "${a.name}" has no suburbs`);
      for (const s of a.suburbs ?? []) {
        const where = `${f}: ${c.name} > ${a.name} > ${s.name}`;
        if (typeof s.lat !== 'number' || typeof s.lon !== 'number') errors.push(`${where}: lat/lon must be numbers`);
        else if (!isInSouthAfrica(s)) errors.push(`${where}: (${s.lat}, ${s.lon}) is outside South Africa — swapped lat/lon?`);
      }
    }
  }
}

try {
  const repo = PlaceRepository.loadFromDir(dir);
  for (const area of repo.listAreas()) {
    for (const s of repo.suburbsInArea(area.id)) {
      const d = haversineKm(area, s);
      if (d > 15) warnings.push(`${s.id} is ${d.toFixed(1)} km from the centre of area ${area.id}`);
    }
  }
  if (!errors.length) {
    console.log(
      `OK: ${repo.listProvinces().length} provinces, ${repo.listCities().length} cities, ` +
        `${repo.listAreas().length} areas, ${repo.listSuburbs().length} suburbs`,
    );
  }
} catch (e) {
  errors.push((e as Error).message);
}

warnings.forEach((w) => console.warn(`warn: ${w}`));
errors.forEach((e) => console.error(`error: ${e}`));
process.exit(errors.length ? 1 : 0);
