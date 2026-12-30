/**
 * Routinen: starten, bearbeiten, neu anlegen, in Ordnern ordnen und kopieren.
 * Ordner gehen auf dem Handy auch ohne Netz (lokale API, Sync).
 */
import { moveFocus, useReturnFocus } from '../../ui/a11y.ts';
import type { Folder, RoutineDetail, RoutineSummary } from '@gt/contracts';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState, useRef } from 'react';
import { Pressable, StyleSheet, Text, View, type ViewInstance } from 'react-native';
import { api, errorText } from '../../lib/api.ts';
import { countLabel } from '../../lib/format.ts';
import { groupRoutines } from '../../routines/folders.ts';
import { ActionSheet, type SheetAction } from '../../ui/ActionSheet.tsx';
import { Card } from '../../ui/Card.tsx';
import { Button, Field, Loading, Screen, SectionTitle } from '../../ui/components.tsx';
import { IconButton } from '../../ui/controls.tsx';
import { ConfirmPanel, EmptyState, LoadError } from '../../ui/feedback.tsx';
import { Icon } from '../../ui/icons.tsx';
import { pressState } from '../../ui/states.ts';
import { color, radius, size, space, type } from '../../ui/theme.ts';
import { startWorkout } from '../../workout/start.ts';

type Sheet =
  | { kind: 'routine'; routine: RoutineSummary }
  | { kind: 'move'; routine: RoutineSummary }
  | { kind: 'folder'; folder: Folder };

/** Ordnername eingeben: neuer Ordner (folder null) oder umbenennen. */
interface Naming {
  folder: Folder | null;
  name: string;
}

export default function RoutineListScreen() {
  const [list, setList] = useState<RoutineSummary[] | null>(null);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [naming, setNaming] = useState<Naming | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Folder | null>(null);
  // Jede neue Rückfrage holt sich Fokus und Bild, auch wenn schon eine offen ist.
  const [round, setRound] = useState(0);
  // Nach „Behalten“ zurück zum Menüknopf des Ordners.
  const [asked, setAsked] = useState<string | null>(null);
  const trigger = useReturnFocus(confirmDelete !== null);
  const newFolder = useRef<ViewInstance>(null);

  const load = useCallback(async () => {
    const [routines, loaded] = await Promise.all([
      api<RoutineSummary[]>('GET', '/routines'),
      api<Folder[]>('GET', '/routine-folders'),
    ]);
    setList(routines);
    setFolders(loaded);
  }, []);

  useFocusEffect(
    useCallback(() => {
      load().catch((caught: unknown) => {
        setError(errorText(caught));
      });
    }, [load]),
  );

  /** Änderung ausführen, danach neu laden. */
  const run = (action: () => Promise<unknown>) => {
    setError('');
    action()
      .then(load)
      .catch((caught: unknown) => {
        setError(errorText(caught));
      });
  };

  const start = (routineId: string) => {
    setBusy(routineId);
    setError('');
    startWorkout(routineId)
      .catch((caught: unknown) => {
        setError(errorText(caught));
      })
      .finally(() => {
        setBusy(null);
      });
  };

  const saveName = () => {
    if (naming === null) return;
    const { folder, name } = naming;
    run(async () => {
      if (folder === null) {
        await api<Folder>('POST', '/routine-folders', { name, position: folders.length });
      } else {
        await api<Folder>('PATCH', `/routine-folders/${folder.id}`, { name });
      }
      setNaming(null);
    });
  };

  const menu = sheetActions(sheet, folders, {
    move: (routine) => {
      setSheet({ kind: 'move', routine });
    },
    copy: (routine) => {
      run(() => api<RoutineDetail>('POST', `/routines/${routine.id}/copy`));
    },
    moveTo: (routine, folderId) => {
      run(() => api<RoutineDetail>('PATCH', `/routines/${routine.id}/folder`, { folderId }));
    },
    rename: (folder) => {
      setNaming({ folder, name: folder.name });
    },
    remove: (folder) => {
      setAsked(folder.id);
      setConfirmDelete(folder);
      setRound((current) => current + 1);
    },
  });

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Routinen' }} />
      <View style={styles.toolbar}>
        <Button
          label="Neue Routine"
          stretch
          compact
          onPress={() => {
            router.push('/routinen/neu');
          }}
        />
        <Button
          ref={newFolder}
          label="Neuer Ordner"
          variant="secondary"
          onPress={() => {
            setNaming({ folder: null, name: '' });
          }}
        />
      </View>
      {naming !== null && (
        <Card style={styles.form}>
          <Field
            label={naming.folder === null ? 'Name des Ordners' : 'Neuer Name'}
            required
            value={naming.name}
            onChangeText={(name) => {
              setNaming({ ...naming, name });
            }}
            onSubmitEditing={saveName}
            autoFocus
            maxLength={60}
          />
          <View style={styles.pair}>
            <Button label="Speichern" onPress={saveName} />
            <Button
              label="Abbrechen"
              variant="secondary"
              onPress={() => {
                setNaming(null);
              }}
            />
          </View>
        </Card>
      )}
      {confirmDelete !== null && (
        <ConfirmPanel
          key={round}
          text={`Ordner „${confirmDelete.name}“ löschen? Die Routinen darin bleiben erhalten und stehen danach ohne Ordner.`}
          confirmLabel="Ordner löschen"
          cancelLabel="Behalten"
          onConfirm={() => {
            const { id } = confirmDelete;
            // Der Ordner verschwindet samt Menüknopf: Fokus auf „Neuer Ordner“.
            setAsked(null);
            setConfirmDelete(null);
            moveFocus(newFolder.current);
            run(() => api('DELETE', `/routine-folders/${id}`));
          }}
          onCancel={() => {
            setConfirmDelete(null);
          }}
        />
      )}
      <LoadError
        message={error}
        onRetry={
          list === null
            ? () => {
                run(() => Promise.resolve());
              }
            : undefined
        }
      />
      {list === null ? (
        error === '' && <Loading />
      ) : list.length === 0 && folders.length === 0 ? (
        <EmptyState icon="exercises">
          Eine Routine ist ein fester Trainingsplan mit Übungen und Sätzen, zum Beispiel
          „Oberkörper“ oder „Beine“. Leg eine an und starte sie danach mit einem Tipp. Die Werte vom
          letzten Mal stehen dann schon da.
        </EmptyState>
      ) : (
        groupRoutines(list, folders).map(({ folder, routines }) => (
          <View key={folder?.id ?? 'ohne-ordner'} style={styles.group}>
            {(folder !== null || folders.length > 0) && (
              <View style={styles.folderHeader}>
                <View style={styles.folderText}>
                  <SectionTitle>{folder === null ? 'Ohne Ordner' : folder.name}</SectionTitle>
                  <Text style={styles.meta}>
                    {countLabel(routines.length, 'Routine', 'Routinen')}
                  </Text>
                </View>
                {folder !== null && (
                  <IconButton
                    {...(folder.id === asked ? { ref: trigger } : {})}
                    icon="more"
                    label={`Ordner ${folder.name}: Aktionen`}
                    onPress={() => {
                      setSheet({ kind: 'folder', folder });
                    }}
                  />
                )}
              </View>
            )}
            {folder !== null && routines.length === 0 && (
              <Text style={styles.meta}>Noch leer.</Text>
            )}
            {routines.map((routine) => (
              <Card key={routine.id}>
                <View style={styles.row}>
                  <Pressable
                    role="link"
                    aria-label={`${routine.name} bearbeiten`}
                    onPress={() => {
                      router.push(`/routinen/${routine.id}`);
                    }}
                    style={(state) => {
                      const { pressed, hovered } = pressState(state);
                      return [styles.link, (pressed || hovered === true) && styles.pressed];
                    }}
                  >
                    <View style={styles.linkText}>
                      <Text style={styles.name}>{routine.name}</Text>
                      <Text style={styles.meta} numberOfLines={2}>
                        {routine.assignedByTrainer ? 'Vom Trainer · ' : ''}
                        {routine.exerciseNames.length === 0
                          ? 'Noch keine Übungen'
                          : routine.exerciseNames.join(', ')}
                      </Text>
                    </View>
                    <Icon name="forward" color={color.textMuted} size={20} />
                  </Pressable>
                  <IconButton
                    icon="more"
                    label={`${routine.name}: Aktionen`}
                    onPress={() => {
                      setSheet({ kind: 'routine', routine });
                    }}
                  />
                </View>
                <Button
                  label="Starten"
                  variant="secondary"
                  stretch
                  compact
                  accessibilityLabel={`${routine.name} starten`}
                  busy={busy === routine.id}
                  onPress={() => {
                    start(routine.id);
                  }}
                />
              </Card>
            ))}
          </View>
        ))
      )}
      <ActionSheet
        title={menu.title}
        actions={menu.items}
        onClose={() => {
          setSheet(null);
        }}
      />
    </Screen>
  );
}

interface SheetHandlers {
  move: (routine: RoutineSummary) => void;
  copy: (routine: RoutineSummary) => void;
  moveTo: (routine: RoutineSummary, folderId: string | null) => void;
  rename: (folder: Folder) => void;
  remove: (folder: Folder) => void;
}

/** Inhalt des „…“-Menüs je nach geöffnetem Eintrag. */
function sheetActions(
  sheet: Sheet | null,
  folders: readonly Folder[],
  on: SheetHandlers,
): { title: string | null; items: SheetAction[] } {
  if (sheet === null) return { title: null, items: [] };
  if (sheet.kind === 'routine') {
    const { routine } = sheet;
    return {
      title: routine.name,
      items: [
        { label: 'In Ordner verschieben', onPress: () => on.move(routine) },
        { label: 'Kopieren', onPress: () => on.copy(routine) },
      ],
    };
  }
  if (sheet.kind === 'move') {
    const { routine } = sheet;
    return {
      title: `${routine.name} verschieben`,
      items: [
        ...folders.map((folder) => ({
          label: folder.name,
          selected: routine.folderId === folder.id,
          onPress: () => on.moveTo(routine, folder.id),
        })),
        {
          label: 'Ohne Ordner',
          selected: routine.folderId === null,
          onPress: () => on.moveTo(routine, null),
        },
      ],
    };
  }
  const { folder } = sheet;
  return {
    title: folder.name,
    items: [
      { label: 'Umbenennen', onPress: () => on.rename(folder) },
      { label: 'Löschen', danger: true, onPress: () => on.remove(folder) },
    ],
  };
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space[2] },
  pair: { flexDirection: 'row', flexWrap: 'wrap', gap: space[2] },
  form: { gap: space[4] },
  group: { gap: space[2] },
  folderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    paddingTop: space[4],
  },
  folderText: { flex: 1, gap: space[1] },
  row: { flexDirection: 'row', alignItems: 'center', gap: space[2] },
  link: {
    flex: 1,
    minHeight: size.target,
    flexDirection: 'row',
    alignItems: 'center',
    gap: space[2],
    borderRadius: radius.sm,
  },
  pressed: { backgroundColor: color.surface2 },
  linkText: { flex: 1, gap: space[1] },
  name: { ...type.h3, color: color.textPrimary },
  meta: { ...type.bodySmall, color: color.textMuted },
});
