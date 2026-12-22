/**
 * A ride's route, small enough to keep on its summary.
 *
 * The samples hold a position every second — about 175 KB for a three-hour ride
 * — and a heatmap of a season would have to read all of them. Simplified to
 * what is visible at street zoom and packed as an encoded polyline, the same
 * route is one or two kilobytes.
 */

export type LatLng = [lat: number, lng: number];

/** How far the simplified line may stray from the ridden one. */
const TOLERANCE_METRES = 8;
const METRES_PER_DEGREE = 111_320;

/** Null when the ride has no usable positions — an indoor ride, say. */
export function encodeTrack(latlng: Float64Array | undefined): string | null {
  if (!latlng) return null;
  const points: LatLng[] = [];
  for (let i = 0; i + 1 < latlng.length; i += 2) {
    const lat = latlng[i];
    const lng = latlng[i + 1];
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || (lat === 0 && lng === 0)) continue;
    const last = points[points.length - 1];
    if (last && last[0] === lat && last[1] === lng) continue;
    points.push([lat, lng]);
  }
  if (points.length < 2) return null;
  return encodePolyline(simplify(points));
}

/** Douglas–Peucker, iterative: a long ride recurses deep enough to overflow. */
function simplify(points: LatLng[]): LatLng[] {
  const scale = Math.cos((points[0][0] * Math.PI) / 180);
  const x = points.map((p) => p[1] * scale * METRES_PER_DEGREE);
  const y = points.map((p) => p[0] * METRES_PER_DEGREE);
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [a, b] = stack.pop()!;
    const dx = x[b] - x[a];
    const dy = y[b] - y[a];
    const length2 = dx * dx + dy * dy;
    let worst = TOLERANCE_METRES ** 2;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const t =
        length2 > 0
          ? Math.min(1, Math.max(0, ((x[i] - x[a]) * dx + (y[i] - y[a]) * dy) / length2))
          : 0;
      const off = (x[i] - x[a] - t * dx) ** 2 + (y[i] - y[a] - t * dy) ** 2;
      if (off > worst) {
        worst = off;
        at = i;
      }
    }
    if (at < 0) continue;
    keep[at] = 1;
    stack.push([a, at], [at, b]);
  }
  return points.filter((_, i) => keep[i]);
}

/** Google's encoded polyline format, at five decimals (about a metre). */
export function encodePolyline(points: LatLng[]): string {
  let out = "";
  let lat = 0;
  let lng = 0;
  const put = (delta: number) => {
    let v = delta < 0 ? ~(delta << 1) : delta << 1;
    while (v >= 0x20) {
      out += String.fromCharCode((0x20 | (v & 0x1f)) + 63);
      v >>= 5;
    }
    out += String.fromCharCode(v + 63);
  };
  for (const p of points) {
    const a = Math.round(p[0] * 1e5);
    const b = Math.round(p[1] * 1e5);
    put(a - lat);
    put(b - lng);
    lat = a;
    lng = b;
  }
  return out;
}

export function decodePolyline(encoded: string): LatLng[] {
  const points: LatLng[] = [];
  let i = 0;
  let lat = 0;
  let lng = 0;
  const take = () => {
    let shift = 0;
    let v = 0;
    let byte;
    do {
      byte = encoded.charCodeAt(i++) - 63;
      v |= (byte & 0x1f) << shift;
      shift += 5;
    } while (byte >= 0x20);
    return v & 1 ? ~(v >> 1) : v >> 1;
  };
  while (i < encoded.length) {
    lat += take();
    lng += take();
    points.push([lat / 1e5, lng / 1e5]);
  }
  return points;
}

export function metresBetween(a: LatLng, b: LatLng): number {
  const rad = Math.PI / 180;
  const s =
    Math.sin(((b[0] - a[0]) * rad) / 2) ** 2 +
    Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(((b[1] - a[1]) * rad) / 2) ** 2;
  return 2 * 6_371_008.8 * Math.asin(Math.min(1, Math.sqrt(s)));
}
