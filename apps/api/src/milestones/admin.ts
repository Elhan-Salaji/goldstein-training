/**
 * Meilensteine verwalten (#63). Nur Admins, die Datenbank erlaubt Schreiben
 * nur mit Rolle admin (RLS meilenstein_admin). Gelöscht wird nicht, ein
 * Meilenstein wird deaktiviert: Erreichte Meilensteine der Nutzer bleiben.
 */
import type { AdminMilestone, MilestoneCreate, MilestoneUpdate } from '@gt/contracts';
import { milestoneRuleSchema } from '@gt/contracts';
import { parseRule } from '@gt/domain';
import { and, asc, eq, isNull } from 'drizzle-orm';
import type { Transaction } from '../db/client.ts';
import { exercise, milestoneDefinition } from '../db/schema/index.ts';
import { exerciseLabels } from '../exercises/repository.ts';
import type { FieldError } from '../routes/validation.ts';

type Row = typeof milestoneDefinition.$inferSelect;

async function toApi(tx: Transaction, rows: Row[]): Promise<AdminMilestone[]> {
  const rules = rows.map((row) => milestoneRuleSchema.safeParse(row.rule));
  const labels = await exerciseLabels(
    tx,
    rules.flatMap((rule) =>
      rule.success && 'exerciseId' in rule.data ? [rule.data.exerciseId] : [],
    ),
  );
  return rows.flatMap((row, index) => {
    const rule = rules[index];
    // Regeln, die nicht (mehr) passen, zeigt die Liste nicht an. Sie greifen auch nicht.
    if (rule === undefined || !rule.success) return [];
    return [
      {
        id: row.id,
        key: row.key,
        name: row.name,
        description: row.description,
        rule: rule.data,
        active: row.active,
        exerciseName:
          'exerciseId' in rule.data ? (labels.get(rule.data.exerciseId)?.name ?? null) : null,
      },
    ];
  });
}

export async function listMilestones(tx: Transaction): Promise<AdminMilestone[]> {
  const rows = await tx
    .select()
    .from(milestoneDefinition)
    .orderBy(asc(milestoneDefinition.active), asc(milestoneDefinition.name));
  return (await toApi(tx, rows)).sort((a, b) => Number(b.active) - Number(a.active));
}

export async function getMilestone(tx: Transaction, id: string): Promise<AdminMilestone | null> {
  const rows = await tx.select().from(milestoneDefinition).where(eq(milestoneDefinition.id, id));
  return (await toApi(tx, rows))[0] ?? null;
}

/** Die Regel muss @gt/domain verstehen, Übungen müssen gemeinsame, aktive Übungen sein. */
export async function checkRule(
  tx: Transaction,
  rule: MilestoneCreate['rule'] | undefined,
): Promise<FieldError[]> {
  if (rule === undefined) return [];
  if (parseRule(rule) === null) {
    return [{ field: 'rule', message: 'Diese Regel kennt die App nicht.' }];
  }
  if (!('exerciseId' in rule)) return [];
  const [found] = await tx
    .select({ id: exercise.id })
    .from(exercise)
    .where(
      and(
        eq(exercise.id, rule.exerciseId),
        isNull(exercise.ownerId),
        isNull(exercise.deletedAt),
        eq(exercise.status, 'active'),
      ),
    );
  return found === undefined
    ? [{ field: 'rule.exerciseId', message: 'Übung nicht gefunden oder ausgeblendet.' }]
    : [];
}

export async function createMilestone(tx: Transaction, input: MilestoneCreate): Promise<string> {
  const [row] = await tx
    .insert(milestoneDefinition)
    .values({
      key: input.key,
      name: input.name,
      description: input.description,
      rule: input.rule,
      active: input.active,
    })
    .returning({ id: milestoneDefinition.id });
  if (row === undefined) throw new Error('Meilenstein nicht angelegt');
  return row.id;
}

export async function updateMilestone(
  tx: Transaction,
  id: string,
  input: MilestoneUpdate,
): Promise<boolean> {
  const rows = await tx
    .update(milestoneDefinition)
    .set({
      ...(input.name === undefined ? {} : { name: input.name }),
      ...(input.description === undefined ? {} : { description: input.description }),
      ...(input.rule === undefined ? {} : { rule: input.rule }),
      ...(input.active === undefined ? {} : { active: input.active }),
    })
    .where(eq(milestoneDefinition.id, id))
    .returning({ id: milestoneDefinition.id });
  return rows.length > 0;
}
