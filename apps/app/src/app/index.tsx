import { Redirect } from 'expo-router';
import { useSession } from '../lib/session.tsx';
import { Loading } from '../ui/components.tsx';

/** Bis Phase 3 gibt es nur den Admin-Bereich. */
export default function Start() {
  const { me } = useSession();
  if (me === undefined) return <Loading />;
  return <Redirect href={me === null ? '/anmelden' : '/admin/uebungen'} />;
}
