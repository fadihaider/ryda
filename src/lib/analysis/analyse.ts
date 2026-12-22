import { toProfile, type RiderSettings } from "@/lib/rider-settings";
import { heartProfile } from "./heart";
import { computeRideMetrics, type LoadSource, type RideMetrics } from "./metrics";
import { estimatePower } from "./power";
import type { EstimatedPower, RideMeta, RideStreams } from "./types";

/**
 * One ride, analysed.
 *
 * The browser and the server each derive a ride's figures from its samples, and
 * they agree because both do it here. Neither takes the other's word for a
 * number: a summary computed last month, by an older model or for a rider who
 * has since changed weight, must not overwrite one computed today.
 */

/** Raise when the same samples and settings would now give different figures. */
const MODEL_VERSION = 2;

/** Identifies the model and the settings a summary was derived with. */
export function analysisKey(s: RiderSettings): string {
  return [
    MODEL_VERSION,
    s.riderKg,
    s.bikeKg,
    s.positionId,
    s.surfaceId,
    s.ftp,
    s.lthr,
    s.maxHr,
    s.restingHr,
    s.sex,
  ].join("|");
}

/** The figures kept on a ride's row, on either side. */
export interface AnalysisSummary {
  durationSeconds: number;
  movingSeconds: number;
  distanceMeters: number;
  elevationGainMeters: number;
  meanPower: number;
  weightedPower: number;
  load: number;
  loadSource: LoadSource;
  meanHeartRate: number | null;
  decouplingPercent: number | null;
  confidence: string;
  analysisKey: string;
}

export interface RideAnalysis extends EstimatedPower {
  metrics: RideMetrics;
  summary: AnalysisSummary;
}

export function analyseRide(
  streams: RideStreams,
  meta: RideMeta,
  settings: RiderSettings,
): RideAnalysis {
  const profile = toProfile(settings);
  const { watts, confidence } = estimatePower(streams, meta, profile);
  const metrics = computeRideMetrics({
    watts,
    time: streams.time,
    distance: streams.distance,
    altitude: streams.altitude,
    heartrate: streams.heartrate,
    paused: streams.paused,
    ftp: profile.ftp,
    heart: heartProfile(settings),
  });
  return {
    watts,
    confidence,
    metrics,
    summary: {
      durationSeconds: metrics.durationSeconds,
      movingSeconds: metrics.movingSeconds,
      distanceMeters: metrics.distanceMeters,
      elevationGainMeters: metrics.elevationGainMeters,
      meanPower: metrics.meanPower,
      weightedPower: metrics.weightedPower,
      load: metrics.load,
      loadSource: metrics.loadSource,
      meanHeartRate: metrics.meanHeartRate,
      decouplingPercent: metrics.decoupling?.percent ?? null,
      confidence: confidence.level,
      analysisKey: analysisKey(settings),
    },
  };
}
