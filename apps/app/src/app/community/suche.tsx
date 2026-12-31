/** Personen suchen: Nutzername oder Anzeigename, ab zwei Zeichen. */
import type { Person } from '@gt/contracts';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { PersonRow } from '../../community/PersonRow.tsx';
import { errorText, network } from '../../lib/api.ts';
import { CardList } from '../../ui/Card.tsx';
import { Field, Screen } from '../../ui/components.tsx';
import { EmptyState, LoadError } from '../../ui/feedback.tsx';

export default function SearchScreen() {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Person[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setFound(null);
      setError('');
      return undefined;
    }
    // Erst suchen, wenn das Tippen kurz pausiert. Antworten älterer Suchen verwerfen (#165).
    let current = true;
    const timer = setTimeout(() => {
      network<Person[]>('GET', `/profiles?q=${encodeURIComponent(q)}`)
        .then((list) => {
          if (!current) return;
          setFound(list);
          setError('');
        })
        .catch((caught: unknown) => {
          if (current) setError(errorText(caught));
        });
    }, 250);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query]);

  return (
    <Screen>
      <Stack.Screen options={{ title: 'Personen suchen' }} />
      <Field
        label="Name oder Nutzername"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        autoFocus
        hint={query.trim().length < 2 ? 'Gib mindestens zwei Zeichen ein.' : undefined}
      />
      <LoadError message={error} />
      {found !== null &&
        (found.length === 0 ? (
          <EmptyState icon="search">Niemand gefunden.</EmptyState>
        ) : (
          <CardList>
            {found.map((person) => (
              <PersonRow key={person.userId} person={person} />
            ))}
          </CardList>
        ))}
    </Screen>
  );
}
