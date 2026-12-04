/** Stammdaten einmal pro Sitzung laden (Muskeln, Geräte, Messgrößen je Übungstyp). */
import type { MasterData } from '@gt/contracts';
import type { MetricsByType } from '../workout/draft.ts';
import { api } from './api.ts';

let pending: Promise<MasterData> | null = null;

export function masterData(): Promise<MasterData> {
  pending ??= api<MasterData>('GET', '/master-data').catch((error: unknown) => {
    pending = null;
    throw error;
  });
  return pending;
}

export async function metricsByType(): Promise<MetricsByType> {
  const data = await masterData();
  return Object.fromEntries(data.exerciseTypes.map((entry) => [entry.type, entry.metrics]));
}
