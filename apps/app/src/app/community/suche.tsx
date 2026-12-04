/** Personen suchen: Nutzername oder Anzeigename, ab zwei Zeichen. */
import type { Person } from '@gt/contracts';
import { Stack } from 'expo-router';
import { useEffect, useState } from 'react';
import { PersonRow } from '../../community/PersonRow.tsx';
import { errorText, network } from '../../lib/api.ts';
import { Body, ErrorText, Field, Screen } from '../../ui/components.tsx';

export default function SearchScreen() {
  const [query, setQuery] = useState('');
  const [found, setFound] = useState<Person[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setFound(null);
      return undefined;
    }
    // Erst suchen, wenn das Tippen kurz pausiert.
    const timer = setTimeout(() => {
      network<Person[]>('GET', `/profiles?q=${encodeURIComponent(q)}`)
        .then((list) => {
          setFound(list);
          setError('');
        })
        .catch((caught: unknown) => {
          setError(errorText(caught));
        });
    }, 250);
    return () => {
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
      />
      <ErrorText>{error}</ErrorText>
      {found !== null &&
        (found.length === 0 ? (
          <Body muted>Niemand gefunden.</Body>
        ) : (
          found.map((person) => <PersonRow key={person.userId} person={person} />)
        ))}
    </Screen>
  );
}
