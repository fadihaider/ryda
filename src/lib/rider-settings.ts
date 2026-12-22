import { DEFAULT_PROFILE, type RiderProfile } from "@/lib/analysis/types";

/**
 * Rider settings.
 *
 * Mass and drag area scale the power estimate almost linearly, so leaving them
 * at defaults is the difference between a useful number and a decorative one.
 * These live in localStorage until there's a database; the shape matches what
 * the settings table will store.
 */
export const RIDER_SETTINGS_KEY = "ryda-rider";

/**
 * Drag area presets, m². Anchored on wind-tunnel work (Barry et al. 2015)
 * where an upright-hoods position measures ~0.34 m², with the other positions
 * scaled by the measured power ratios from the same study.
 */
export const POSITIONS: { id: string; label: string; cda: number; hint: string }[] = [
  { id: "upright", label: "Upright", cda: 0.4, hint: "sitting up, hands on the tops" },
  { id: "hoods", label: "Hoods", cda: 0.34, hint: "the default road position" },
  { id: "drops", label: "Drops", cda: 0.31, hint: "hands in the drops" },
  { id: "aero", label: "Aero", cda: 0.28, hint: "low drops or clip-on bars" },
];

/** Rolling resistance presets. Road tyres on asphalt sit around 0.004–0.005. */
export const SURFACES: { id: string; label: string; crr: number }[] = [
  { id: "fast-road", label: "Fast road tyres", crr: 0.004 },
  { id: "road", label: "Road tyres", crr: 0.005 },
  { id: "gravel", label: "Gravel tyres", crr: 0.008 },
];

export interface RiderSettings {
  riderKg: number;
  bikeKg: number;
  positionId: string;
  surfaceId: string;
  ftp: number;
  /**
   * Lactate threshold heart rate, bpm. Zero when unknown.
   *
   * Anchoring heart-rate zones on LTHR rather than maximum heart rate, because
   * LTHR can be read off a hard hour of riding, while a true maximum needs an
   * effort most riders never make — and `220 - age` is wrong by ~10 bpm for
   * most people, which is a whole zone.
   */
  lthr: number;
  /** Highest heart rate the rider reaches, bpm. Zero when unknown, in which
   *  case heart-rate load assumes the threshold sits at 90% of it. */
  maxHr: number;
  restingHr: number;
  /** Selects the exponent in Banister's TRIMP, which was fitted separately for
   *  men and women. Nothing else reads it. */
  sex: "M" | "F";
  /**
   * False until the rider has actually entered their details.
   *
   * A silent default produces confidently wrong watts — mass scales the whole
   * estimate — so the UI needs to know the difference between "75 kg because
   * they weigh 75 kg" and "75 kg because nobody asked".
   */
  configured: boolean;
}

export const DEFAULT_SETTINGS: RiderSettings = {
  riderKg: 75,
  bikeKg: 9,
  positionId: "hoods",
  surfaceId: "road",
  ftp: 250,
  lthr: 0,
  maxHr: 0,
  restingHr: 55,
  sex: "M",
  configured: false,
};

export function toProfile(settings: RiderSettings): RiderProfile {
  const position = POSITIONS.find((p) => p.id === settings.positionId);
  const surface = SURFACES.find((s) => s.id === settings.surfaceId);
  return {
    ...DEFAULT_PROFILE,
    riderKg: settings.riderKg,
    bikeKg: settings.bikeKg,
    cda: position?.cda ?? DEFAULT_PROFILE.cda,
    crr: surface?.crr ?? DEFAULT_PROFILE.crr,
    ftp: settings.ftp,
  };
}

export function loadSettings(): RiderSettings {
  if (typeof localStorage === "undefined") return DEFAULT_SETTINGS;
  try {
    const raw = localStorage.getItem(RIDER_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<RiderSettings>;
    return sanitise({ ...DEFAULT_SETTINGS, ...parsed });
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveSettings(settings: RiderSettings): void {
  try {
    localStorage.setItem(RIDER_SETTINGS_KEY, JSON.stringify(sanitise(settings)));
  } catch {
    // Private mode — settings just won't persist.
  }
}

/** What each number may be. Zero is allowed as well where it means "not set". */
export const BOUNDS = {
  riderKg: [30, 200],
  bikeKg: [3, 40],
  ftp: [50, 600],
  lthr: [90, 220],
  maxHr: [100, 230],
  restingHr: [30, 80],
} as const;

/**
 * Clamp to physically sensible ranges so a typo can't produce nonsense watts.
 *
 * Exported because the settings API validates with this and nothing else. A
 * second validator on the server would be a second set of bounds to keep in
 * step, and mass scales the whole power estimate almost linearly — the two
 * drifting apart means the same rider gets different watts depending on which
 * client last saved.
 */
export function sanitise(s: RiderSettings): RiderSettings {
  const clamp = (field: keyof typeof BOUNDS) => {
    const [lo, hi] = BOUNDS[field];
    if (!Number.isFinite(s[field])) return DEFAULT_SETTINGS[field];
    const value = Math.min(hi, Math.max(lo, s[field]));
    // Mass can be fractional. Watts and beats are stored as whole numbers.
    return field.endsWith("Kg") ? value : Math.round(value);
  };
  return {
    riderKg: clamp("riderKg"),
    bikeKg: clamp("bikeKg"),
    positionId: POSITIONS.some((p) => p.id === s.positionId)
      ? s.positionId
      : DEFAULT_SETTINGS.positionId,
    surfaceId: SURFACES.some((x) => x.id === s.surfaceId)
      ? s.surfaceId
      : DEFAULT_SETTINGS.surfaceId,
    ftp: clamp("ftp"),
    // Zero means "not set" and must survive the clamp, so it is checked first.
    lthr: s.lthr > 0 ? clamp("lthr") : 0,
    maxHr: s.maxHr > 0 ? clamp("maxHr") : 0,
    restingHr: clamp("restingHr"),
    sex: s.sex === "F" ? "F" : "M",
    configured: s.configured === true,
  };
}
