/**
 * Karten, Listenzeilen und Kennzahlen. Eine Karte ist ein eigenständiges
 * Objekt mit Fläche und Rahmen; Karten stecken nie in Karten.
 */
import { type Href, Link } from 'expo-router';
import { Children, Fragment, isValidElement, type ReactNode } from 'react';
import {
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import { Icon } from './icons.tsx';
import { pressState } from './states.ts';
import { color, radius, size, space, stroke, type } from './theme.ts';

export function Card({
  children,
  variant = 'default',
  style,
}: {
  children: ReactNode;
  /** `active`: nur „Workout läuft“. `danger`: Rückfrage. `list`: Zeilen bringen ihren Abstand mit. */
  variant?: 'default' | 'active' | 'danger' | 'list';
  style?: StyleProp<ViewStyle>;
}) {
  return (
    <View
      style={[
        styles.card,
        variant === 'active' && styles.active,
        variant === 'danger' && styles.danger,
        variant === 'list' && styles.list,
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function Divider() {
  return <View style={styles.divider} />;
}

/** Karte mit Zeilen: Trennlinie dazwischen, keine nach der letzten. */
export function CardList({ children }: { children: ReactNode }) {
  const rows = Children.toArray(children);
  return (
    <Card variant="list">
      {rows.map((row, index) => (
        <Fragment key={isValidElement(row) && row.key !== null ? row.key : index}>
          {index > 0 && <Divider />}
          {row}
        </Fragment>
      ))}
    </Card>
  );
}

export function ListRow({
  title,
  meta,
  leading,
  trailing,
  onPress,
  href,
  role = 'button',
  accessibilityLabel,
  selected = false,
  disabled = false,
  invalid = false,
  expanded,
  muted = false,
  children,
}: {
  title: string;
  /** Zweite Zeile, höchstens zwei Zeilen lang. */
  meta?: string | undefined;
  leading?: ReactNode;
  trailing?: ReactNode;
  /** Vorhanden: antippbar, rechts mit Pfeil. */
  onPress?: (() => void) | undefined;
  /** Statt `onPress`: echter Link, im Browser mit eigener Adresse. */
  href?: Href;
  role?: 'button' | 'link';
  accessibilityLabel?: string;
  selected?: boolean;
  disabled?: boolean;
  invalid?: boolean;
  /** Aufklappbare Zeile: Pfeil nach unten bzw. oben. */
  expanded?: boolean | undefined;
  /** Titel zurückgenommen, z. B. ohne Werte. */
  muted?: boolean;
  /** Zusatz unter Titel und Meta, z. B. ein Balken. */
  children?: ReactNode;
}) {
  const content = (
    <>
      {selected && <View style={[styles.accentBar, { backgroundColor: color.accent }]} />}
      {invalid && <View style={[styles.accentBar, { backgroundColor: color.error }]} />}
      {leading}
      <View style={styles.text}>
        <Text style={[styles.title, (muted || disabled) && styles.mutedText]}>{title}</Text>
        {meta !== undefined && meta !== '' && (
          <Text style={styles.meta} numberOfLines={2}>
            {meta}
          </Text>
        )}
        {children}
      </View>
      {trailing}
      {selected && <Icon name="check" color={color.textPrimary} size={20} />}
      {(onPress !== undefined || href !== undefined) && !disabled && (
        <Icon
          name={expanded === undefined ? 'forward' : expanded ? 'up' : 'down'}
          color={color.textMuted}
          size={20}
        />
      )}
    </>
  );
  if (href !== undefined) {
    return (
      <Link href={href} asChild>
        {/* Link reicht keine Stilfunktion durch, deshalb liegt das Aussehen innen. */}
        <Pressable aria-label={accessibilityLabel} {...({ dataSet: { focus: 'inner' } } as object)}>
          {(state) => {
            const { pressed, hovered } = pressState(state);
            return (
              <View style={[styles.row, (pressed || hovered === true) && styles.pressed]}>
                {content}
              </View>
            );
          }}
        </Pressable>
      </Link>
    );
  }
  if (onPress === undefined) {
    return <View style={[styles.row, selected && styles.selected]}>{content}</View>;
  }
  return (
    <Pressable
      role={role}
      aria-label={accessibilityLabel}
      aria-expanded={expanded}
      aria-disabled={disabled}
      aria-current={selected ? true : undefined}
      disabled={disabled}
      onPress={onPress}
      // Der Fokusring liegt in Zeilen innen.
      {...({ dataSet: { focus: 'inner' } } as object)}
      style={(state) => {
        const { pressed, hovered } = pressState(state);
        return [
          styles.row,
          selected && styles.selected,
          (pressed || hovered === true) && styles.pressed,
        ];
      }}
    >
      {content}
    </Pressable>
  );
}

/** Zahl und Einheit bleiben zusammen, umbrochen wird nur zwischen den Teilen. */
export const keepUnits = (value: string): string =>
  value.replace(/(\d) (?=h\b|min\b|kg\b|Wdh\.)/g, '$1\u00a0');

/** Zeichenbreiten in `dataLarge` (Inter 600, 24 px), im Browser nachgemessen. */
const glyphWidth = (glyph: string): number => {
  if (/\d/.test(glyph)) return 15.4;
  if (/[\s.,il:]/.test(glyph)) return 7;
  return /[mMW]/.test(glyph) ? 23 : 14;
};

/**
 * Passt ein Wert in die halbe Zeile? Sonst bräche er mitten in der Einheit um.
 * 108 px gehen für Seitenrand, Abstand und Kachelrand ab; auf sehr schmalen
 * Geräten bleibt ein Zehntel Reserve.
 */
export const needsFullRow = (value: string, width: number, fontScale: number): boolean => {
  const text = [...value].reduce((sum, glyph) => sum + glyphWidth(glyph), 0);
  return text * (width < 360 ? 1.1 : 1) * fontScale > (width - 108) / 2;
};

/** Zwei Kennzahlen je Zeile. */
export function StatTiles({ children }: { children: ReactNode }) {
  return <View style={styles.tiles}>{children}</View>;
}

export function StatTile({
  label,
  shortLabel,
  value,
  comparison,
}: {
  label: string;
  /** Unter 360 px statt `label`, wo dessen Wort mitten umbräche. */
  shortLabel?: string;
  value: string;
  comparison?: string;
}) {
  const { width, fontScale } = useWindowDimensions();
  // Ein langer Wert (320 px: „22.225 kg“, „100 Wdh.“) bekommt die ganze Zeile statt umzubrechen.
  const wide = needsFullRow(value, width, fontScale);
  return (
    <Card style={[styles.tile, wide && styles.tileWide]}>
      {shortLabel !== undefined && width < 360 ? (
        <>
          {/* Screenreader lesen den ausgeschriebenen Namen. */}
          <Text aria-hidden style={styles.overline}>
            {shortLabel}
          </Text>
          <Text style={styles.spokenOnly}>{label}</Text>
        </>
      ) : (
        <Text style={styles.overline}>{label}</Text>
      )}
      <Text style={styles.value}>{keepUnits(value)}</Text>
      {comparison !== undefined && <Text style={styles.comparison}>{comparison}</Text>}
    </Card>
  );
}

const styles = StyleSheet.create({
  spokenOnly: { position: 'absolute', width: 1, height: 1, overflow: 'hidden', opacity: 0 },
  card: {
    backgroundColor: color.surface1,
    borderWidth: stroke.thin,
    borderColor: color.borderSubtle,
    borderRadius: radius.lg,
    padding: space[4],
    gap: space[2],
  },
  active: { borderColor: color.accent },
  danger: { borderColor: color.error },
  list: { padding: 0, gap: 0, overflow: 'hidden' },
  divider: { height: stroke.thin, backgroundColor: color.divider },
  row: {
    minHeight: size.row,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[3],
    paddingVertical: space[3],
    paddingHorizontal: space[4],
  },
  selected: { backgroundColor: color.accentSurface },
  pressed: { backgroundColor: color.surface2 },
  accentBar: { position: 'absolute', left: 0, top: 0, bottom: 0, width: stroke.accentBar },
  text: { flex: 1, gap: space[1] },
  title: { ...type.bodyStrong, color: color.textPrimary },
  mutedText: { color: color.textMuted },
  meta: { ...type.bodySmall, color: color.textMuted },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  tile: { flexGrow: 1, flexBasis: '45%', gap: space[1] },
  tileWide: { flexBasis: '100%' },
  overline: { ...type.overline, color: color.textMuted },
  value: { ...type.dataLarge, color: color.textPrimary },
  comparison: { ...type.caption, color: color.textMuted },
});
