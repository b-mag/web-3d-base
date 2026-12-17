/**
 * Where map pictures come from. The defaults need no account or key, so the template works out of the box:
 *  - street:    OpenStreetMap's standard tiles — fine for development and demos; their usage policy forbids
 *               heavy use, so use a commercial provider (or your own tile server) in production.
 *  - satellite: Sentinel-2 cloudless 2016 by EOX (CC BY 4.0: free, also commercially, with attribution). About
 *               10 m per pixel, so it is soft when zoomed in to street level.
 *  - terrain:   AWS Terrain Tiles (Terrarium elevation, open data).
 * Override any of them with Vite environment variables (apps/web/.env.local), e.g.
 *   VITE_MAP_STREET_URL=https://api.maptiler.com/maps/streets/256/{z}/{x}/{y}.png?key=YOUR_KEY
 *   VITE_MAP_STREET_ATTRIBUTION=© MapTiler © OpenStreetMap contributors
 */
export interface Attribution {
  text: string;
  href?: string;
}

export interface TileSource {
  id: 'street' | 'satellite' | 'terrain';
  label: string;
  url: string;
  maxZoom: number;
  attribution: Attribution[];
}

const env = (import.meta.env ?? {}) as Record<string, string | undefined>;

function source(id: TileSource['id'], label: string, url: string, maxZoom: number, attribution: Attribution[]): TileSource {
  const key = id.toUpperCase();
  const customUrl = env[`VITE_MAP_${key}_URL`];
  const customAttribution = env[`VITE_MAP_${key}_ATTRIBUTION`];
  return {
    id,
    label,
    url: customUrl || url,
    maxZoom: Number(env[`VITE_MAP_${key}_MAX_ZOOM`] ?? maxZoom),
    attribution: customUrl ? (customAttribution ? [{ text: customAttribution }] : []) : attribution,
  };
}

export const TILE_SOURCES: Record<TileSource['id'], TileSource> = {
  street: source('street', 'Street', 'https://tile.openstreetmap.org/{z}/{x}/{y}.png', 19, [
    { text: '© OpenStreetMap contributors', href: 'https://www.openstreetmap.org/copyright' },
  ]),
  satellite: source('satellite', 'Satellite', 'https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless_3857/default/g/{z}/{y}/{x}.jpg', 15, [
    { text: 'Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH (Contains modified Copernicus Sentinel data 2016 & 2017)', href: 'https://s2maps.eu' },
  ]),
  terrain: source('terrain', 'Terrain', 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', 12, [
    { text: 'Terrain: AWS Terrain Tiles (USGS 3DEP, SRTM, GMTED2010 and others)', href: 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md' },
  ]),
};

/** Natural Earth (public domain) state outlines, drawn under the tiles and on their own when offline. */
export const OUTLINE_ATTRIBUTION: Attribution = { text: 'Outlines: Natural Earth', href: 'https://www.naturalearthdata.com' };
