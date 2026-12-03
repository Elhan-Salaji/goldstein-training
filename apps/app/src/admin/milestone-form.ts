/** Formularzustand für Meilensteine im Admin-Bereich (#63). */
import type { AdminMilestone, MILESTONE_METRIC_LABELS } from '@gt/contracts';

export type MilestoneMetric = keyof typeof MILESTONE_METRIC_LABELS;

export const EXERCISE_METRICS: readonly MilestoneMetric[] = [
  'exercise_max_reps',
  'exercise_max_weight',
];

export interface MilestoneForm {
  key: string;
  name: string;
  description: string;
  metric: MilestoneMetric;
  /** Als Text, damit „2,5“ beim Tippen stehen bleibt. */
  threshold: string;
  exerciseId: string | null;
  exerciseName: string | null;
  active: boolean;
}

export const emptyMilestoneForm: MilestoneForm = {
  key: '',
  name: '',
  description: '',
  metric: 'workout_count',
  threshold: '',
  exerciseId: null,
  exerciseName: null,
  active: true,
};

export function fromMilestone(milestone: AdminMilestone): MilestoneForm {
  return {
    key: milestone.key,
    name: milestone.name,
    description: milestone.description,
    metric: milestone.rule.metric,
    threshold: String(milestone.rule.threshold).replace('.', ','),
    exerciseId: 'exerciseId' in milestone.rule ? milestone.rule.exerciseId : null,
    exerciseName: milestone.exerciseName,
    active: milestone.active,
  };
}

/** Schlüssel aus dem Namen vorschlagen: „Erster Klimmzug“ → „erster-klimmzug“. */
export function suggestKey(name: string): string {
  return name
    .toLowerCase()
    .replaceAll('ä', 'ae')
    .replaceAll('ö', 'oe')
    .replaceAll('ü', 'ue')
    .replaceAll('ß', 'ss')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
    .replace(/-+$/, '');
}

function rule(form: MilestoneForm) {
  const threshold = Number(form.threshold.trim().replace(',', '.'));
  return EXERCISE_METRICS.includes(form.metric)
    ? { metric: form.metric, exerciseId: form.exerciseId ?? '', threshold }
    : { metric: form.metric, threshold };
}

export function toCreatePayload(form: MilestoneForm) {
  return {
    key: form.key.trim(),
    name: form.name.trim(),
    description: form.description.trim(),
    rule: rule(form),
    active: form.active,
  };
}

/** Nur geänderte Felder, der Schlüssel bleibt fest. */
export function toUpdatePayload(form: MilestoneForm, original: MilestoneForm) {
  const payload: Record<string, unknown> = {};
  if (form.name.trim() !== original.name) payload['name'] = form.name.trim();
  if (form.description.trim() !== original.description) {
    payload['description'] = form.description.trim();
  }
  if (form.active !== original.active) payload['active'] = form.active;
  const next = rule(form);
  if (JSON.stringify(next) !== JSON.stringify(rule(original))) payload['rule'] = next;
  return payload;
}
