/**
 * Name, Rolle und Zustand der Bausteine, so wie React Native Web sie ausgibt.
 * Die Kennungen `button:` und `field:` nutzen Maestro und Playwright.
 */
import { createElement, type ReactElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { CardList, keepUnits, ListRow, needsFullRow, StatTile } from './Card.tsx';
import { Button, Chip, Field, fieldHint, Loading } from './components.tsx';
import { CheckToggle, IconButton, SelectRow, SetCell, Tabs } from './controls.tsx';
import { Badge, ConfirmPanel, EmptyState, Notice, ProgressBar, SaveStatus } from './feedback.tsx';
import { HeaderTitle, NO_HEADER_TITLE, PLAIN_HEADER_TITLE } from './header-title.tsx';
import { ScreenHeader } from './ScreenHeader.tsx';

vi.mock('expo-router', () => ({ Link: () => null }));
// react-native-svg lässt sich ohne Metro nicht laden; die Symbole sind reiner Schmuck.
vi.mock('./icons.tsx', () => ({
  Icon: ({ name }: { name: string }) => createElement('i', { 'data-icon': name }),
}));

const html = (element: ReactElement) => renderToStaticMarkup(element);
const nothing = () => {};

describe('Button', () => {
  it('behält Namen und Kennung, auch beim Laden (F6)', () => {
    const out = html(createElement(Button, { label: 'Speichern', onPress: nothing, busy: true }));
    expect(out).toContain('aria-label="Speichern"');
    expect(out).toContain('data-testid="button:Speichern"');
    expect(out).toContain('aria-busy="true"');
    expect(out).toContain('aria-disabled="true"');
    expect(out).toContain('role="progressbar"');
  });

  it('meldet deaktiviert', () => {
    const out = html(createElement(Button, { label: 'Ok', onPress: nothing, disabled: true }));
    expect(out).toContain('aria-disabled="true"');
  });
});

describe('Field', () => {
  it('kennzeichnet Pflicht und verbindet den Fehlertext mit dem Feld', () => {
    const out = html(
      createElement(Field, { label: 'E-Mail', required: true, error: 'Bitte prüfen' }),
    );
    expect(out).toContain('data-testid="field:E-Mail"');
    expect(out).toContain('aria-label="E-Mail"');
    expect(out).toContain('Pflicht');
    expect(out).toContain('aria-required="true"');
    expect(out).toContain('aria-invalid="true"');
    const id = /aria-describedby="([^"]+)"/.exec(out)?.[1] ?? 'fehlt';
    expect(out).toContain(`id="${id}"`);
    expect(out).toContain('role="alert"');
  });

  it('meldet ohne Fehler keinen', () => {
    const out = html(createElement(Field, { label: 'Name' }));
    expect(out).toContain('aria-invalid="false"');
    expect(out).not.toContain('Pflicht');
  });
});

describe('Korrekturen aus der Abnahme', () => {
  it('SelectRow verbindet Pflicht und Fehlertext mit dem Feld (M3)', () => {
    const out = html(
      createElement(SelectRow, {
        label: 'Muskel',
        value: undefined,
        onPress: nothing,
        required: true,
        error: 'Bitte wählen',
      }),
    );
    // Für Buttons nicht vorgesehen, die Beschreibung trägt beides (R6).
    expect(out).not.toContain('aria-required');
    expect(out).not.toContain('aria-invalid');
    const ids = /aria-describedby="([^"]+)"/.exec(out)?.[1]?.split(' ') ?? [];
    expect(ids).toHaveLength(2);
    for (const id of ids) expect(out).toContain(`id="${id}"`);
  });

  it('Field: nativ stehen Pflicht und Fehler im Hinweis', () => {
    expect(fieldHint(true, 'Bitte prüfen')).toBe('Pflichtfeld. Bitte prüfen');
    expect(fieldHint(false, undefined)).toBeUndefined();
  });

  it('ScreenHeader kürzt den Titel nicht und kennt die zweite Ebene', () => {
    const title = 'Sehr langer Übungsname '.repeat(6);
    const out = html(createElement(ScreenHeader, { title, onBack: nothing }));
    expect(out).toContain(title);
    expect(out).not.toContain('line-clamp');
    expect(out.match(/<h1/g)).toHaveLength(1);
    const inner = html(createElement(ScreenHeader, { title, onBack: nothing, level: 2 }));
    expect(inner).toContain('<h2');
    expect(inner).not.toContain('<h1');
  });

  it('Kopfzeile: Überschrift nur, wo die Seite keine eigene hat', () => {
    expect(html(createElement(HeaderTitle, { children: 'Routinen' }))).toContain('<h1');
    const plain = html(createElement(PLAIN_HEADER_TITLE.headerTitle, { children: 'Mein Trainer' }));
    expect(plain).toContain('Mein Trainer');
    expect(plain).not.toContain('<h1');
    // Leer, aber nicht null: Bei null schreibt iOS den Titel selbst in die Kopfzeile.
    const none = html(NO_HEADER_TITLE.headerTitle());
    expect(none).not.toBe('');
    expect(none.replace(/<[^>]*>/g, '')).toBe('');
  });
});

describe('Auswahl und Zustände', () => {
  it('Chip: Einfachauswahl ist radio mit Häkchen', () => {
    const out = html(
      createElement(Chip, { label: 'Normal', single: true, selected: true, onPress: nothing }),
    );
    expect(out).toContain('role="radio"');
    expect(out).toContain('aria-checked="true"');
    expect(out).toContain('data-icon="check"');
  });

  it('Chip: zweitrangige Wahl steht im Text', () => {
    const out = html(
      createElement(Chip, { label: 'Waden', tone: 'muted', selected: true, onPress: nothing }),
    );
    expect(out).toContain('Waden (Hilfsmuskel)');
    expect(out).not.toContain('data-icon="check"');
  });

  it('CheckToggle: offen ohne Häkchen (A6), erledigt mit', () => {
    const open = html(
      createElement(CheckToggle, { label: 'Satz 1', checked: false, onPress: nothing }),
    );
    expect(open).toContain('role="checkbox"');
    expect(open).toContain('aria-checked="false"');
    expect(open).not.toContain('data-icon="check"');
    const done = html(
      createElement(CheckToggle, { label: 'Satz 1', checked: true, onPress: nothing }),
    );
    expect(done).toContain('data-icon="check"');
  });

  it('SetCell meldet einen Fehler', () => {
    const out = html(createElement(SetCell, { 'aria-label': 'kg Satz 1', invalid: true }));
    expect(out).toContain('aria-invalid="true"');
    expect(out).toContain('aria-label="kg Satz 1"');
  });

  it('SelectRow nennt Wert oder „Wählen“ im Namen', () => {
    const out = html(
      createElement(SelectRow, { label: 'Muskel', value: undefined, onPress: nothing }),
    );
    expect(out).toContain('aria-label="Muskel: Wählen"');
  });

  it('Tabs markieren den aktiven Reiter', () => {
    const out = html(
      createElement(Tabs<'a' | 'b'>, {
        label: 'Ansicht',
        value: 'b',
        onChange: nothing,
        tabs: [
          { value: 'a', label: 'Eins' },
          { value: 'b', label: 'Zwei' },
        ],
      }),
    );
    expect(out).toContain('role="tablist"');
    expect(out.match(/aria-selected="true"/g)).toHaveLength(1);
  });

  it('IconButton hat einen Namen', () => {
    const out = html(
      createElement(IconButton, { icon: 'more', label: 'Optionen', onPress: nothing }),
    );
    expect(out).toContain('aria-label="Optionen"');
  });
});

describe('Listen und Rückmeldungen', () => {
  it('ListRow hat nur antippbar einen Pfeil', () => {
    expect(html(createElement(ListRow, { title: 'A', onPress: nothing }))).toContain(
      'data-icon="forward"',
    );
    expect(html(createElement(ListRow, { title: 'A' }))).not.toContain('data-icon="forward"');
    expect(
      html(createElement(ListRow, { title: 'A', expanded: true, onPress: nothing })),
    ).toContain('aria-expanded="true"');
  });

  it('CardList trennt Zeilen, nicht nach der letzten', () => {
    const rows = (count: number) =>
      html(
        createElement(CardList, {
          children: Array.from({ length: count }, (_, index) =>
            createElement(ListRow, { key: index, title: String(index) }),
          ),
        }),
      ).match(/<div/g)?.length ?? 0;
    // Die erste Zeile kommt allein, jede weitere mit genau einer Trennlinie.
    expect(rows(2) - rows(1) - (rows(1) - rows(0))).toBe(1);
    expect(rows(3) - rows(2)).toBe(rows(2) - rows(1));
  });

  it('Notice sagt Fehler als alert an, offline als status', () => {
    expect(html(createElement(Notice, { kind: 'error', children: 'x' }))).toContain('role="alert"');
    expect(html(createElement(Notice, { kind: 'offline', children: 'x' }))).toContain(
      'role="status"',
    );
  });

  it('ProgressBar trägt Wert als Text und für Screenreader', () => {
    const out = html(
      createElement(ProgressBar, { value: 1, max: 3, label: 'Fortschritt', text: '1 von 3' }),
    );
    expect(out).toContain('aria-valuenow="1"');
    expect(out).toContain('1 von 3');
  });

  it('SaveStatus, EmptyState, ConfirmPanel, StatTile, Badge, ScreenHeader, Loading', () => {
    expect(html(createElement(SaveStatus, { saving: true }))).toContain('Speichert …');
    expect(html(createElement(SaveStatus, { saving: false }))).toContain('Gespeichert');
    expect(html(createElement(EmptyState, { icon: 'history', children: 'Leer' }))).toContain(
      'Leer',
    );
    const confirm = html(
      createElement(ConfirmPanel, {
        text: 'Sicher?',
        confirmLabel: 'Löschen',
        cancelLabel: 'Behalten',
        onConfirm: nothing,
        onCancel: nothing,
      }),
    );
    expect(confirm).toContain('button:Löschen');
    expect(confirm).toContain('button:Behalten');
    expect(html(createElement(StatTile, { label: 'Sätze', value: '7' }))).toContain('7');
    expect(html(createElement(Badge, { tone: 'record', children: '1 Rekord' }))).toContain(
      'data-icon="trophy"',
    );
    const header = html(createElement(ScreenHeader, { title: 'Workout', onBack: nothing }));
    expect(header).toContain('aria-label="Zurück"');
    expect(header).toContain('<h1');
    expect(html(createElement(Loading))).toContain('aria-label="Lädt"');
  });
});

describe('Kennzahlen', () => {
  it('lange Werte bekommen die ganze Zeile, mit größerer Schrift früher', () => {
    expect(needsFullRow('100 Wdh.', 320, 1)).toBe(true);
    expect(needsFullRow('22.225 kg', 320, 1)).toBe(true);
    expect(needsFullRow('480 kg', 320, 1)).toBe(false);
    expect(needsFullRow('22.225 kg', 412, 1)).toBe(false);
    expect(needsFullRow('480 kg', 320, 1.3)).toBe(true);
    // 390 px: Die Dauer passt in die halbe Zeile, ein sehr langer Wert nicht.
    expect(needsFullRow('12 h 24 min', 390, 1)).toBe(false);
    expect(needsFullRow('1.046.856 kg', 390, 1)).toBe(true);
    // 412 px: Hier brach die Einheit zwischen „k“ und „g“.
    expect(needsFullRow('1.046.856 kg', 412, 1)).toBe(true);
    expect(needsFullRow('100 Wdh.', 320, 1)).toBe(true);
  });

  it('Zahl und Einheit bleiben zusammen', () => {
    expect(keepUnits('222,3 kg')).toBe('222,3\u00a0kg');
    expect(keepUnits('100 Wdh.')).toBe('100\u00a0Wdh.');
    expect(keepUnits('1 h 5 min')).toBe('1\u00a0h 5\u00a0min');
  });
});
