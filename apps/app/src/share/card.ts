/**
 * Teilbares Bild eines Workouts (#62) als SVG, 1080 × 1350 (Hochformat für
 * Instagram). Bewusst ohne Notizen: Dort können Gesundheitsangaben stehen
 * (Schmerzen, Verletzungen). Körperdaten gehören nie dazu.
 */
import type { WorkoutDetail } from '@gt/contracts';
import { berlinDay, countLabel, formatKg, formatLongDay, formatMinutes } from '../lib/format.ts';
import { formatRecordValue, RECORD_SHORT } from '../lib/records.ts';
import { color, font, radius, space, stroke } from '../ui/theme.ts';
import { formatPrevious, fromDetail, liveVolume, type MetricsByType } from '../workout/draft.ts';

export const CARD_WIDTH = 1080;
export const CARD_HEIGHT = 1350;
const MAX_EXERCISES = 6;

export interface ShareData {
  name: string;
  date: string;
  stats: { label: string; value: string }[];
  records: string[];
  exercises: { name: string; detail: string }[];
  moreExercises: number;
}

export function shareData(workout: WorkoutDetail, byType: MetricsByType): ShareData {
  const completed = workout.exercises.flatMap((exercise) =>
    exercise.sets.filter((set) => set.completed && set.setType !== 'warmup'),
  );
  const names = new Map(workout.exercises.map((exercise) => [exercise.exerciseId, exercise.name]));
  const withSets = workout.exercises.filter((exercise) =>
    exercise.sets.some((set) => set.completed),
  );
  return {
    name: workout.name,
    date: formatLongDay(berlinDay(new Date(workout.startedAt))),
    stats: [
      { label: 'Dauer', value: formatMinutes(workout.startedAt, workout.endedAt) || '–' },
      { label: 'Volumen', value: formatKg(liveVolume(fromDetail(workout, byType), byType)) },
      { label: 'Sätze', value: String(completed.length) },
      { label: 'Rekorde', value: String(workout.records.length) },
    ],
    records: workout.records
      .filter((record) => record.type !== 'best_workout_volume')
      .slice(0, 3)
      .map(
        (record) =>
          `${names.get(record.exerciseId) ?? ''}: ${RECORD_SHORT[record.type]} ${formatRecordValue(record.type, record.value)}`,
      ),
    exercises: withSets.slice(0, MAX_EXERCISES).map((exercise) => {
      const done = exercise.sets.filter((set) => set.completed && set.setType !== 'warmup');
      const best = done.reduce<(typeof done)[number] | undefined>(
        (top, set) =>
          top === undefined || (set.metrics['weight_kg'] ?? 0) > (top.metrics['weight_kg'] ?? 0)
            ? set
            : top,
        undefined,
      );
      const metrics = byType[exercise.exerciseType] ?? [];
      return {
        name: exercise.name,
        detail: `${countLabel(done.length, 'Satz', 'Sätze')}${
          best === undefined ? '' : ` · bester ${formatPrevious(metrics, best.metrics)}`
        }`,
      };
    }),
    moreExercises: Math.max(0, withSets.length - MAX_EXERCISES),
  };
}

/** Die fünf in XML reservierten Zeichen. Das SVG wird nur als Bild gezeichnet, nie als DOM. */
const XML_ENTITIES: Readonly<Record<string, string>> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&apos;',
};

/** In einem Durchgang, damit kein Ersetzen ein früheres erneut trifft. */
const escape = (text: string): string =>
  text.replace(/[&<>"']/g, (character) => XML_ENTITIES[character] ?? '');

/** Kürzt lange Namen, damit nichts aus dem Bild läuft. */
const fit = (text: string, max: number): string =>
  text.length <= max ? text : `${text.slice(0, max - 1).trimEnd()}…`;

/** Das Bild ist dreimal so breit wie eine Telefonansicht; Maße aus dem Thema mal drei. */
const SCALE = 3;
const MARGIN = space[5] * SCALE;
const GAP = space[2] * SCALE;
const INSET = space[3] * SCALE;
const CONTENT = CARD_WIDTH - 2 * MARGIN;
const TILE_WIDTH = (CONTENT - GAP) / 2;
const TILE_HEIGHT = 170;
/** Sperrung der Versalzeilen wie bei den Overlines. */
const TRACKING = 0.08;

export function shareCardSvg(data: ShareData): string {
  const parts: string[] = [];
  // Ohne Gewicht: Es steckt im Familiennamen der Schrift.
  // Ohne Anführungszeichen: Die SVG-Vorschau in der App versteht keine maskierten.
  const text = (
    x: number,
    y: number,
    content: string,
    {
      size,
      fill,
      family = font.body,
      anchor = 'start',
      spacing = 0,
    }: {
      size: number;
      fill: string;
      family?: string;
      anchor?: 'start' | 'middle' | 'end';
      spacing?: number;
    },
  ) =>
    parts.push(
      `<text x="${String(x)}" y="${String(y)}" font-family="${escape(family)}" font-size="${String(size)}" fill="${fill}" text-anchor="${anchor}" letter-spacing="${String(spacing)}">${escape(content)}</text>`,
    );
  const rect = (
    x: number,
    y: number,
    width: number,
    height: number,
    paint: { fill: string; stroke?: string; rounded?: boolean },
  ) =>
    parts.push(
      `<rect x="${String(x)}" y="${String(y)}" width="${String(width)}" height="${String(height)}"` +
        `${paint.rounded === true ? ` rx="${String(radius.lg * SCALE)}"` : ''} fill="${paint.fill}"` +
        `${paint.stroke === undefined ? '' : ` stroke="${paint.stroke}" stroke-width="${String(stroke.thin * SCALE)}"`}/>`,
    );

  rect(0, 0, CARD_WIDTH, CARD_HEIGHT, { fill: color.background });
  rect(0, 0, CARD_WIDTH, 12, { fill: color.accent });
  parts.push(
    `<text x="${String(MARGIN)}" y="140" font-family="${escape(font.headingBold)}" font-size="44" letter-spacing="6"><tspan fill="${color.accent}">GOLD</tspan><tspan fill="${color.textPrimary}">STEIN</tspan></text>`,
  );
  text(MARGIN, 250, data.date.toUpperCase(), {
    size: 30,
    fill: color.textSecondary,
    family: font.headingSemiBold,
    spacing: 30 * TRACKING,
  });
  // Lange Namen kleiner, damit sie im Bild bleiben.
  const long = data.name.length > 16;
  text(MARGIN, 340, fit(data.name.toUpperCase(), long ? 22 : 16), {
    size: long ? 52 : 72,
    fill: color.textPrimary,
    family: font.headingBold,
  });

  data.stats.forEach((stat, index) => {
    const x = MARGIN + (index % 2) * (TILE_WIDTH + GAP);
    const y = 420 + Math.floor(index / 2) * (TILE_HEIGHT + GAP);
    rect(x, y, TILE_WIDTH, TILE_HEIGHT, {
      fill: color.surface1,
      stroke: color.borderSubtle,
      rounded: true,
    });
    text(x + INSET, y + 60, stat.label.toUpperCase(), {
      size: 26,
      fill: color.textMuted,
      family: font.bodySemiBold,
      spacing: 26 * TRACKING,
    });
    text(x + INSET, y + 134, stat.value, {
      size: 60,
      fill: color.textPrimary,
      family: font.bodySemiBold,
    });
  });

  let y = 860;
  if (data.records.length > 0) {
    rect(MARGIN, y - 50, CONTENT, 30 + data.records.length * 52, {
      fill: 'none',
      stroke: color.accent,
      rounded: true,
    });
    data.records.forEach((record, index) => {
      const line = y + index * 52;
      text(MARGIN + INSET, line, '★', { size: 32, fill: color.accent });
      text(MARGIN + INSET + 44, line, fit(record, 44), {
        size: 32,
        fill: color.textPrimary,
        family: font.bodySemiBold,
      });
    });
    y += data.records.length * 52 + 70;
  }
  data.exercises.forEach((exercise) => {
    if (y > CARD_HEIGHT - 150) return;
    text(MARGIN, y, fit(exercise.name, 32), {
      size: 32,
      fill: color.textPrimary,
      family: font.bodySemiBold,
    });
    text(CARD_WIDTH - MARGIN, y, exercise.detail, {
      size: 28,
      fill: color.textSecondary,
      anchor: 'end',
    });
    y += 56;
  });
  if (data.moreExercises > 0 && y <= CARD_HEIGHT - 150) {
    text(MARGIN, y, `+ ${countLabel(data.moreExercises, 'weitere Übung', 'weitere Übungen')}`, {
      size: 28,
      fill: color.textMuted,
    });
  }
  text(CARD_WIDTH / 2, CARD_HEIGHT - 60, 'goldsteinpt.de', {
    size: 28,
    fill: color.accent,
    family: font.headingSemiBold,
    anchor: 'middle',
    spacing: 4,
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${String(CARD_WIDTH)}" height="${String(CARD_HEIGHT)}" viewBox="0 0 ${String(CARD_WIDTH)} ${String(CARD_HEIGHT)}">${parts.join('')}</svg>`;
}
