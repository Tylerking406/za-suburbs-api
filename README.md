# za-suburbs-api 🇿🇦

An open-source REST API for **South African suburbs and towns**, built on **OpenStreetMap**, that understands how
people actually describe where they live.

> "I'm from **Rugby**, Cape Town" → you're in the **Milnerton** area → here are the driving schools in
> Rugby, **Sanddrift**, Milnerton Ridge, Century City, …

It was built for platforms where learners **search, compare and book driving schools near them**, but the place
data and lookup work for any "find things near me" use case in South Africa.

## Features

- **Suburb → area grouping.** Suburbs roll up into the broader area locals identify with (Rugby, Sanddrift,
  Brooklyn … → Milnerton). Searches cover the whole area by default.
- **Forgiving location input.** Accepts `"rugby cape town"`, `"Sandrift"` (misspelt), `"Tableview"`, raw
  `lat`/`lon` from a phone's GPS, or a street address, which goes through OpenStreetMap Nominatim and snaps to
  the nearest known suburb.
- **Driving school search.** Uses OpenStreetMap (`amenity=driving_school` via the Overpass API), merged with your own
  platform's **bookable** partner schools. Partner schools rank first and replace their duplicate OSM listings.
- **Polite to OSM.** Caches responses, throttles Nominatim to 1 request/second, sends a User-Agent, and includes
  attribution.
- **Pluggable.** Swap the geocoder, or plug your own database in as a `SchoolProvider`.

## Quick start

```bash
git clone https://github.com/Tylerking406/za-suburbs-api.git && cd za-suburbs-api
npm install
cp .env.example .env        # set OSM_USER_AGENT to identify your app
npm run dev                 # http://localhost:3000
```

Or with Docker: `docker build -t za-suburbs-api . && docker run -p 3000:3000 -e OSM_USER_AGENT="myapp/1.0" za-suburbs-api`

## API

All responses are JSON. IDs are `<city>/<slug>`, e.g. `cape-town/rugby`.

| Method & path | What it does |
|---|---|
| `GET /health` | Liveness check + dataset counts |
| `GET /v1/provinces` | Provinces in the dataset |
| `GET /v1/cities?province=western-cape` | Cities |
| `GET /v1/areas?city=cape-town` | Areas, each with its suburbs |
| `GET /v1/areas/cape-town/milnerton` | One area and all its suburbs |
| `GET /v1/suburbs?q=sand&city=cape-town` | Autocomplete suburbs (typo-tolerant) |
| `GET /v1/suburbs/cape-town/rugby` | A suburb, its area, and neighbouring suburbs |
| `GET /v1/locate?q=rugby cape town` or `?lat=..&lon=..` | Resolve free text or GPS to suburb + area + city |
| `GET /v1/driving-schools?q=Rugby, Cape Town` | Driving schools near a place |

### `GET /v1/driving-schools`

| Param | Default | Notes |
|---|---|---|
| `q` | – | Free text: `"Rugby, Cape Town"`, `"sandrift"`, `"12 Koeberg Rd Brooklyn"` |
| `lat`, `lon` | – | Use instead of `q` (e.g. from the browser's geolocation) |
| `scope` | `area` | `area` = whole area (Milnerton), `suburb` = only that suburb, `radius` = plain distance |
| `radiusKm` | `2` per suburb / `5` for radius | Max 25 |
| `limit` | `50` | Max 200 |

Example response (trimmed):

```json
{
  "data": [
    {
      "id": "partner:example-1",
      "source": "partner",
      "name": "Example Driving Academy",
      "bookable": true,
      "bookingUrl": "https://your-platform.example/book/example-1",
      "suburb": { "id": "cape-town/sanddrift", "name": "Sanddrift" },
      "area": { "id": "cape-town/milnerton", "name": "Milnerton" },
      "distanceKm": 1.88
    },
    {
      "id": "osm:node/123456",
      "source": "osm",
      "name": "Some Driving School",
      "phone": "+27 21 …",
      "bookable": false,
      "suburb": { "id": "cape-town/milnerton", "name": "Milnerton" },
      "distanceKm": 2.6,
      "osmUrl": "https://www.openstreetmap.org/node/123456"
    }
  ],
  "meta": {
    "location": { "suburb": { "name": "Rugby" }, "area": { "name": "Milnerton", "suburbs": [ … ] } },
    "scope": "area",
    "searchedSuburbs": [ { "id": "cape-town/rugby", "name": "Rugby" }, { "id": "cape-town/sanddrift", "name": "Sanddrift" } ],
    "count": 2,
    "warnings": [],
    "attribution": "Data © OpenStreetMap contributors, ODbL."
  }
}
```

If the user gives only a city (`q=Cape Town`), the API returns **422** with the list of areas, so your UI can ask
"Which part of Cape Town?".

## How it works

```
"Rugby, Cape Town"
      │
      ▼
LocationResolver ── 1. match curated dataset (names, aliases, typos)
      │             2. else Nominatim geocode → snap to nearest known suburb
      ▼
Suburb: Rugby  →  Area: Milnerton  →  [Rugby, Sanddrift, Milnerton, Century City, …]
      │
      ▼
DrivingSchoolService ── OSM provider: one Overpass query, "around" each suburb centre
                     └─ Partner provider: your registered (bookable) schools
      │
      ▼
merge + de-duplicate → tag each school with its suburb/area → sort (bookable first, then distance)
```

## Integrating with your platform

Your registered schools are what make results **bookable**. Two options:

1. **Quick:** point `PARTNER_SCHOOLS_FILE` at a JSON file (see `data/partner-schools.example.json`).
2. **Production:** implement `SchoolProvider` against your database and pass it into `DrivingSchoolService`
   in `src/server.ts`:

```ts
class DbSchoolProvider implements SchoolProvider {
  readonly name = 'my-db';
  async find({ points, radiusKm, suburbIds }: SearchContext) {
    // SELECT … WHERE suburb_id = ANY($suburbIds) OR within radius of points
    return rows.map((r) => ({ id: `partner:${r.id}`, source: 'partner', bookable: true, ... }));
  }
}
```

## Data coverage

The seed dataset is small. It has approximate centre points, and **contributions are very welcome**:

| Province | City | Areas |
|---|---|---|
| Western Cape | Cape Town | Milnerton, Blaauwberg, City Bowl |
| Gauteng | Johannesburg | Sandton, Soweto |

Places outside the dataset still work through the Nominatim fallback (distance search, no area grouping). See
[CONTRIBUTING.md](CONTRIBUTING.md) to add your area. `npm run import-suburbs` pulls a city's suburb list from OSM
to start from.

## OpenStreetMap usage

- Set `OSM_USER_AGENT` to something that identifies your app. The public Nominatim and Overpass servers are free
  community resources with [usage policies](https://operations.osmfoundation.org/policies/nominatim/). For heavy
  traffic, [self-host](https://nominatim.org/release-docs/latest/admin/Installation/) or use a commercial provider
  and set `NOMINATIM_URL` / `OVERPASS_URL`.
- Driving school data comes from OSM and is © OpenStreetMap contributors (ODbL). Keep the attribution visible in
  your app.

## Development

```bash
npm test               # unit + HTTP tests (offline; OSM calls are mocked)
npm run typecheck
npm run validate-data  # checks data/places/*.json
npm run build && npm start
```

### Checking it works end to end

With the server running (`npm run dev`), run this in a second terminal:

```bash
npm run smoke                                # against http://localhost:3000
npm run smoke -- https://your-deployed-api   # against a deployment
```

This makes real calls to OpenStreetMap (Nominatim + Overpass) and prints PASS/FAIL for each feature, plus the
driving schools it found around Rugby. Zero schools is a valid result: few SA driving schools are mapped on OSM yet.

## License

MIT. See [LICENSE](LICENSE). Map data © OpenStreetMap contributors, ODbL.
