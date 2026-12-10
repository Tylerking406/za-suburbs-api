import type { PlaceRepository } from '../places/repository.js';
import type { ResolvedLocation } from '../places/resolver.js';
import type { Area, Suburb } from '../places/types.js';

export const ref = (x?: { id: string; name: string }) => (x ? { id: x.id, name: x.name } : null);

export function suburbView(repo: PlaceRepository, s: Suburb) {
  return {
    id: s.id,
    name: s.name,
    aliases: s.aliases,
    lat: s.lat,
    lon: s.lon,
    area: ref(repo.getArea(s.areaId)),
    city: ref(repo.getCity(s.cityId)),
    province: ref(repo.getProvince(s.provinceId)),
  };
}

export function areaView(repo: PlaceRepository, a: Area) {
  return {
    id: a.id,
    name: a.name,
    aliases: a.aliases,
    lat: a.lat,
    lon: a.lon,
    city: ref(repo.getCity(a.cityId)),
    province: ref(repo.getProvince(a.provinceId)),
    suburbs: repo.suburbsInArea(a.id).map((s) => ({ id: s.id, name: s.name, lat: s.lat, lon: s.lon })),
  };
}

export function locationView(repo: PlaceRepository, loc: ResolvedLocation) {
  return {
    query: loc.query,
    lat: loc.lat,
    lon: loc.lon,
    source: loc.source,
    displayName: loc.displayName ?? null,
    suburb: ref(loc.suburb),
    area: loc.area ? areaView(repo, loc.area) : null,
    city: ref(loc.city),
    province: ref(loc.province),
  };
}
