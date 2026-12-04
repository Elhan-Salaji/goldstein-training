/**
 * Teilbares Bild eines Workouts (#62) als SVG, 1080 × 1350 (Hochformat für
 * Instagram). Bewusst ohne Notizen: Dort können Gesundheitsangaben stehen
 * (Schmerzen, Verletzungen). Körperdaten gehören nie dazu.
 */
import type { WorkoutDetail } from '@gt/contracts';
import { palette } from '@gt/design-tokens';
import { berlinDay, countLabel, formatKg, formatLongDay, formatMinutes } from '../lib/format.ts';
import { formatRecordValue, RECORD_SHORT } from '../lib/records.ts';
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

// Ohne Anführungszeichen: Die SVG-Vorschau in der App versteht keine maskierten.
const FONT = 'Montserrat, Helvetica Neue, Arial, sans-serif';
const BODY = 'Open Sans, Helvetica Neue, Arial, sans-serif';

export function shareCardSvg(data: ShareData): string {
  const { gold, carbon, graphite, white, silver } = palette;
  const parts: string[] = [];
  const text = (
    x: number,
    y: number,
    content: string,
    {
      size,
      color,
      weight = 400,
      family = BODY,
      anchor = 'start',
      spacing = 0,
    }: {
      size: number;
      color: string;
      weight?: number;
      family?: string;
      anchor?: 'start' | 'middle' | 'end';
      spacing?: number;
    },
  ) =>
    parts.push(
      `<text x="${String(x)}" y="${String(y)}" font-family="${escape(family)}" font-size="${String(size)}" font-weight="${String(weight)}" fill="${color}" text-anchor="${anchor}" letter-spacing="${String(spacing)}">${escape(content)}</text>`,
    );

  parts.push(
    `<rect width="${String(CARD_WIDTH)}" height="${String(CARD_HEIGHT)}" fill="${carbon}"/>`,
  );
  parts.push(`<rect x="0" y="0" width="${String(CARD_WIDTH)}" height="12" fill="${gold}"/>`);
  parts.push(
    `<text x="80" y="140" font-family="${escape(FONT)}" font-size="44" font-weight="700" letter-spacing="6"><tspan fill="${gold}">GOLD</tspan><tspan fill="${white}">STEIN</tspan></text>`,
  );
  text(80, 250, data.date.toUpperCase(), { size: 30, color: silver, family: FONT, spacing: 3 });
  text(80, 340, fit(data.name.toUpperCase(), 24), {
    size: 76,
    color: white,
    weight: 700,
    family: FONT,
  });

  data.stats.forEach((stat, index) => {
    const x = 80 + (index % 2) * 470;
    const y = 420 + Math.floor(index / 2) * 190;
    parts.push(
      `<rect x="${String(x)}" y="${String(y)}" width="450" height="170" fill="${graphite}"/>`,
    );
    text(x + 36, y + 62, stat.label.toUpperCase(), {
      size: 26,
      color: silver,
      family: FONT,
      spacing: 3,
    });
    text(x + 36, y + 136, stat.value, {
      size: 60,
      color: stat.label === 'Rekorde' && stat.value !== '0' ? gold : white,
      weight: 700,
      family: FONT,
    });
  });

  let y = 860;
  if (data.records.length > 0) {
    parts.push(
      `<rect x="80" y="${String(y - 50)}" width="920" height="${String(30 + data.records.length * 52)}" fill="none" stroke="${gold}" stroke-width="3"/>`,
    );
    data.records.forEach((record, index) => {
      text(116, y + index * 52, `★ ${fit(record, 44)}`, { size: 32, color: gold, weight: 700 });
    });
    y += data.records.length * 52 + 70;
  }
  data.exercises.forEach((exercise) => {
    if (y > CARD_HEIGHT - 150) return;
    text(80, y, fit(exercise.name, 34), { size: 32, color: white, weight: 700 });
    text(1000, y, exercise.detail, { size: 28, color: silver, anchor: 'end' });
    y += 56;
  });
  if (data.moreExercises > 0 && y <= CARD_HEIGHT - 150) {
    text(80, y, `+ ${countLabel(data.moreExercises, 'weitere Übung', 'weitere Übungen')}`, {
      size: 28,
      color: silver,
    });
  }
  text(CARD_WIDTH / 2, CARD_HEIGHT - 60, 'goldsteinpt.de', {
    size: 28,
    color: gold,
    family: FONT,
    anchor: 'middle',
    spacing: 4,
  });

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${String(CARD_WIDTH)}" height="${String(CARD_HEIGHT)}" viewBox="0 0 ${String(CARD_WIDTH)} ${String(CARD_HEIGHT)}">${parts.join('')}</svg>`;
}
