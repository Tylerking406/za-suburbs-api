import { fileURLToPath } from 'node:url';
import type { Geocoder, GeocodeResult } from '../src/osm/nominatim.js';
import { PlaceRepository } from '../src/places/repository.js';

export const dataDir = fileURLToPath(new URL('../data/places', import.meta.url));
export const loadRepo = () => PlaceRepository.loadFromDir(dataDir);

export class FakeGeocoder implements Geocoder {
  calls: string[] = [];
  constructor(private readonly results: Record<string, GeocodeResult | null> = {}) {}
  async search(q: string) {
    this.calls.push(q);
    return this.results[q.toLowerCase()] ?? null;
  }
  async reverse() {
    return null;
  }
}
