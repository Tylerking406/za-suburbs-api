# Contributing

Thanks for helping! The most valuable contribution is **local knowledge**: which suburbs belong together.

## Adding or fixing suburbs

Data lives in `data/places/<province>.json`:

```
province -> cities -> areas -> suburbs
```

An **area** is the broader place people say they're from. "Rugby", "Sanddrift" and "Milnerton Ridge"
are separate suburbs, but locals think of them all as *Milnerton*, so they share one area. Search
results for any suburb cover the whole area.

1. Find the suburb on [openstreetmap.org](https://www.openstreetmap.org) and copy its centre point
   (right-click → "Show address"). Optionally add `"osm": "node/<id>"`.
2. Add common misspellings/alternate names to `aliases` (e.g. `"Sandrift"`).
3. A suburb may belong to **one** area only.
4. Run `npm run validate-data` and `npm test`.

To bootstrap a new city, pull its suburb list from OSM, then group them into areas by hand:

```bash
OSM_USER_AGENT="your-app/1.0 (+contact-url)" npm run import-suburbs -- "eThekwini Metropolitan Municipality"
```

## Adding driving schools

Please add them **to OpenStreetMap** (tag `amenity=driving_school`, plus `name`, `phone`, `website`,
`addr:*`) so everyone benefits; they appear here automatically. See the
[OSM wiki](https://wiki.openstreetmap.org/wiki/Tag:amenity%3Ddriving_school).

## Code

- `npm run dev`: watch mode
- `npm test`: unit + API tests (no network needed; OSM calls are faked)
- Keep PRs focused; add a test for behaviour changes.
