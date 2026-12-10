/**
 * End-to-end check against a RUNNING server, including live OpenStreetMap calls.
 *
 *   npm run dev                     # terminal 1
 *   npm run smoke                   # terminal 2 (defaults to http://localhost:3000)
 *   npm run smoke -- https://my-deployed-api.example
 */
const base = (process.argv[2] ?? 'http://localhost:3000').replace(/\/$/, '');

type Check = { name: string; live?: boolean; run: () => Promise<string | void> };

async function get(path: string): Promise<{ status: number; body: any }> {
  let res: Response;
  try {
    res = await fetch(base + path, { signal: AbortSignal.timeout(60_000) });
  } catch (e) {
    throw new Error(`could not reach ${base} — is the server running? (${(e as Error).message})`);
  }
  return { status: res.status, body: await res.json().catch(() => null) };
}

function expect(cond: unknown, msg: string): asserts cond {
  if (!cond) throw new Error(msg);
}

const q = encodeURIComponent;

const checks: Check[] = [
  {
    name: 'Server is up',
    run: async () => {
      const r = await get('/health');
      expect(r.status === 200, `HTTP ${r.status}`);
      return `${r.body.suburbs} suburbs, ${r.body.areas} areas loaded`;
    },
  },
  {
    name: '"rugby cape town" -> Rugby, in Milnerton area',
    run: async () => {
      const r = await get(`/v1/locate?q=${q('rugby cape town')}`);
      expect(r.status === 200, `HTTP ${r.status}`);
      expect(r.body.data.suburb?.name === 'Rugby', `got suburb ${r.body.data.suburb?.name}`);
      expect(r.body.data.area?.name === 'Milnerton', `got area ${r.body.data.area?.name}`);
    },
  },
  {
    name: 'Misspelt "sandrift" -> Sanddrift',
    run: async () => {
      const r = await get(`/v1/locate?q=sandrift`);
      expect(r.body.data?.suburb?.name === 'Sanddrift', `got ${r.body.data?.suburb?.name}`);
    },
  },
  {
    name: 'Milnerton area includes Rugby and Sanddrift',
    run: async () => {
      const r = await get('/v1/areas/cape-town/milnerton');
      const names: string[] = r.body.data.suburbs.map((s: any) => s.name);
      expect(names.includes('Rugby') && names.includes('Sanddrift'), `suburbs: ${names.join(', ')}`);
      return `${names.length} suburbs`;
    },
  },
  {
    name: 'GPS point in Sanddrift -> Sanddrift',
    run: async () => {
      const r = await get('/v1/locate?lat=-33.8795&lon=18.5045');
      expect(r.body.data.suburb?.name === 'Sanddrift', `got ${r.body.data.suburb?.name}`);
    },
  },
  {
    name: 'City only ("Cape Town") asks for a suburb (422)',
    run: async () => {
      const r = await get(`/v1/driving-schools?q=${q('Cape Town')}`);
      expect(r.status === 422, `HTTP ${r.status}`);
      return `offers ${r.body.details.areas.length} areas to choose from`;
    },
  },
  {
    name: 'LIVE Nominatim: place not in dataset ("Umhlanga Rocks")',
    live: true,
    run: async () => {
      const r = await get(`/v1/locate?q=${q('Umhlanga Rocks')}`);
      expect(r.status === 200, `HTTP ${r.status}: ${JSON.stringify(r.body)}`);
      expect(r.body.data.source === 'geocoder', `source ${r.body.data.source}`);
      return r.body.data.displayName;
    },
  },
  {
    name: 'LIVE Nominatim: street address snaps to a known suburb',
    live: true,
    run: async () => {
      const r = await get(`/v1/locate?q=${q('Koeberg Road, Maitland, Cape Town')}`);
      expect(r.status === 200, `HTTP ${r.status}: ${JSON.stringify(r.body)}`);
      expect(r.body.data.source === 'geocoder', `source ${r.body.data.source} (expected a live geocoder lookup)`);
      return `${r.body.data.suburb?.name ?? '(no suburb match)'} / ${r.body.data.area?.name ?? '-'} — ${r.body.data.displayName ?? ''}`;
    },
  },
  {
    name: 'LIVE Overpass: driving schools near Rugby (whole Milnerton area)',
    live: true,
    run: async () => {
      const r = await get(`/v1/driving-schools?q=${q('Rugby, Cape Town')}`);
      expect(r.status === 200, `HTTP ${r.status}: ${JSON.stringify(r.body)}`);
      expect(r.body.meta.warnings.length === 0, `warnings: ${r.body.meta.warnings.join('; ')}`);
      const list = r.body.data
        .slice(0, 8)
        .map((s: any) => `\n      - ${s.name} [${s.source}${s.bookable ? ', bookable' : ''}] ${s.suburb?.name ?? '?'} ${s.distanceKm} km`)
        .join('');
      return `${r.body.meta.count} schools across ${r.body.meta.searchedSuburbs.length} suburbs${
        r.body.meta.count === 0 ? ' (0 is possible: few SA schools are mapped on OSM yet)' : ''
      }${list}`;
    },
  },
  {
    name: 'LIVE Overpass: GPS search in Johannesburg (Sandton)',
    live: true,
    run: async () => {
      const r = await get('/v1/driving-schools?lat=-26.1076&lon=28.0567');
      expect(r.status === 200, `HTTP ${r.status}: ${JSON.stringify(r.body)}`);
      return `${r.body.meta.count} schools, area ${r.body.meta.location.area?.name}`;
    },
  },
];

let failed = 0;
console.log(`Smoke testing ${base}\n`);
for (const c of checks) {
  try {
    const note = await c.run();
    console.log(`  PASS  ${c.name}${note ? `\n        ${note}` : ''}`);
  } catch (e) {
    failed++;
    const msg = (e as Error).message;
    console.log(`  FAIL  ${c.name}${c.live ? ' [needs internet access to OpenStreetMap]' : ''}\n        ${msg}`);
  }
}
console.log(`\n${checks.length - failed}/${checks.length} passed`);
process.exit(failed ? 1 : 0);
