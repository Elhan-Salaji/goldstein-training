/**
 * Routinen: starten, bearbeiten, neu anlegen, in Ordnern ordnen und kopieren.
 * Ordner gehen auf dem Handy auch ohne Netz (lokale API, Sync).
 */
import type { Folder, RoutineDetail, RoutineSummary } from '@gt/contracts';
import { router, Stack, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { api, errorText } from '../../lib/api.ts';
import { countLabel } from '../../lib/format.ts';
import { groupRoutines } from '../../routines/folders.ts';
import { ActionSheet, type SheetAction } from '../../ui/ActionSheet.tsx';
import { Body, Button, colors, ErrorText, Field, Loading, Screen } from '../../ui/components.tsx';
import { Icon } from '../../ui/icons.tsx';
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
      setConfirmDelete(folder);
    },
  });

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Routinen' }} />
      <View style={styles.toolbar}>
        <Button
          label="Neue Routine"
          stretch
          onPress={() => {
            router.push('/routinen/neu');
          }}
        />
        <Button
          label="Neuer Ordner"
          variant="secondary"
          onPress={() => {
            setNaming({ folder: null, name: '' });
          }}
        />
      </View>
      {naming !== null && (
        <View style={styles.panel}>
          <Field
            label={naming.folder === null ? 'Name des Ordners' : 'Neuer Name'}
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
        </View>
      )}
      {confirmDelete !== null && (
        <View style={styles.panel}>
          <Body>
            Ordner „{confirmDelete.name}“ löschen? Die Routinen darin bleiben erhalten und stehen
            danach ohne Ordner.
          </Body>
          <View style={styles.pair}>
            <Button
              label="Ordner löschen"
              variant="danger"
              onPress={() => {
                const { id } = confirmDelete;
                setConfirmDelete(null);
                run(() => api('DELETE', `/routine-folders/${id}`));
              }}
            />
            <Button
              label="Behalten"
              variant="secondary"
              onPress={() => {
                setConfirmDelete(null);
              }}
            />
          </View>
        </View>
      )}
      <ErrorText>{error}</ErrorText>
      {list === null ? (
        error === '' && <Loading />
      ) : list.length === 0 && folders.length === 0 ? (
        <Body muted>
          Eine Routine ist ein fester Trainingsplan mit Übungen und Sätzen, zum Beispiel
          „Oberkörper“ oder „Beine“. Leg eine an und starte sie danach mit einem Tipp. Die Werte vom
          letzten Mal stehen dann schon da.
        </Body>
      ) : (
        groupRoutines(list, folders).map(({ folder, routines }) => (
          <View key={folder?.id ?? 'ohne-ordner'}>
            {(folder !== null || folders.length > 0) && (
              <View style={styles.folderHeader}>
                <Text role="heading" aria-level={2} style={styles.folderName}>
                  {folder === null ? 'Ohne Ordner' : folder.name}
                </Text>
                <Text style={styles.meta}>
                  {countLabel(routines.length, 'Routine', 'Routinen')}
                </Text>
                {folder !== null && (
                  <MoreButton
                    label={`Ordner ${folder.name}: Aktionen`}
                    onPress={() => {
                      setSheet({ kind: 'folder', folder });
                    }}
                  />
                )}
              </View>
            )}
            {folder !== null && routines.length === 0 && (
              <Text style={[styles.meta, { paddingVertical: 8 }]}>Noch leer.</Text>
            )}
            {routines.map((routine) => (
              <View key={routine.id} style={styles.row}>
                <Pressable
                  role="link"
                  aria-label={`${routine.name} bearbeiten`}
                  onPress={() => {
                    router.push(`/routinen/${routine.id}`);
                  }}
                  style={{ flex: 1, gap: 2 }}
                >
                  <Text style={styles.name}>{routine.name}</Text>
                  <Text style={styles.meta} numberOfLines={1}>
                    {routine.assignedByTrainer ? 'Vom Trainer · ' : ''}
                    {routine.exerciseNames.length === 0
                      ? 'Noch keine Übungen'
                      : routine.exerciseNames.join(', ')}
                  </Text>
                </Pressable>
                <Button
                  label="Starten"
                  variant="secondary"
                  accessibilityLabel={`${routine.name} starten`}
                  busy={busy === routine.id}
                  onPress={() => {
                    start(routine.id);
                  }}
                />
                <MoreButton
                  label={`${routine.name}: Aktionen`}
                  onPress={() => {
                    setSheet({ kind: 'routine', routine });
                  }}
                />
              </View>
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

function MoreButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable role="button" aria-label={label} onPress={onPress} style={styles.more}>
      <Icon name="more" color={colors.text} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  toolbar: { flexDirection: 'row', gap: 10 },
  pair: { flexDirection: 'row', gap: 10 },
  panel: { gap: 10, backgroundColor: colors.surface, padding: 14 },
  folderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 12,
    paddingBottom: 4,
  },
  folderName: {
    color: colors.accent,
    fontSize: 13,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
    flexShrink: 1,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: colors.surface,
  },
  name: { color: colors.text, fontSize: 16, fontWeight: '700' },
  meta: { color: colors.muted, fontSize: 13 },
  more: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 'auto',
  },
});
