/* ---------- Raw data file format (data/places/*.json) ---------- */

export interface RawSuburb {
  name: string;
  /** Approximate centre point. */
  lat: number;
  lon: number;
  /** Alternative spellings / names people type, e.g. "Sandrift" for "Sanddrift". */
  aliases?: string[];
  /** Optional link to the OSM object this suburb was taken from, e.g. "node/123". */
  osm?: string;
}

export interface RawArea {
  /** The broader area people identify with, e.g. "Milnerton". */
  name: string;
  aliases?: string[];
  suburbs: RawSuburb[];
}

export interface RawCity {
  name: string;
  municipality?: string;
  aliases?: string[];
  areas: RawArea[];
}

export interface RawProvinceFile {
  province: { name: string; code: string };
  cities: RawCity[];
}

/* ---------- Normalised in-memory model ---------- */

export interface Province {
  id: string;
  name: string;
  code: string;
}

export interface City {
  id: string;
  name: string;
  municipality?: string;
  aliases: string[];
  provinceId: string;
}

export interface Area {
  /** "<city>/<area>", e.g. "cape-town/milnerton" */
  id: string;
  name: string;
  aliases: string[];
  cityId: string;
  provinceId: string;
  suburbIds: string[];
  lat: number;
  lon: number;
}

export interface Suburb {
  /** "<city>/<suburb>", e.g. "cape-town/rugby" */
  id: string;
  name: string;
  aliases: string[];
  lat: number;
  lon: number;
  osm?: string;
  areaId: string;
  cityId: string;
  provinceId: string;
}
