/**
 * Satzwerte (metrics) prüfen. Welche Messgrößen ein Übungstyp hat, steht in
 * der Datenbank (exercise_type_metric, metric_definition, ADR 0012). Neue
 * Messgrößen brauchen hier also keinen Code.
 */

export interface MetricRule {
  key: string;
  required: boolean;
  valueType: 'integer' | 'decimal';
  min: number;
  max: number;
}

export interface MetricIssue {
  key: string;
  message: string;
}

/**
 * complete: Pflichtwerte müssen da sein (abgehakter Satz). Zielwerte in
 * Routinen und offene Sätze dürfen unvollständig sein.
 */
export function checkMetrics(
  metrics: Readonly<Record<string, unknown>>,
  rules: readonly MetricRule[],
  { complete }: { complete: boolean },
): MetricIssue[] {
  const issues: MetricIssue[] = [];
  const byKey = new Map(rules.map((rule) => [rule.key, rule]));
  for (const [key, value] of Object.entries(metrics)) {
    const rule = byKey.get(key);
    if (rule === undefined) {
      issues.push({ key, message: 'Diesen Wert gibt es bei dieser Übung nicht.' });
      continue;
    }
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      issues.push({ key, message: 'Bitte gib eine Zahl ein.' });
    } else if (rule.valueType === 'integer' && !Number.isInteger(value)) {
      issues.push({ key, message: 'Bitte gib eine ganze Zahl ein.' });
    } else if (value < rule.min || value > rule.max) {
      issues.push({ key, message: `Erlaubt sind ${String(rule.min)} bis ${String(rule.max)}.` });
    }
  }
  if (complete) {
    for (const rule of rules) {
      if (rule.required && !(rule.key in metrics)) {
        issues.push({ key: rule.key, message: 'Dieser Wert fehlt.' });
      }
    }
  }
  return issues;
}
