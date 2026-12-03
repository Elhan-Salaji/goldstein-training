import { Redirect } from 'expo-router';
import { useSession } from '../lib/session.tsx';
import { Loading } from '../ui/components.tsx';

/** Bis die Startseite steht: Admins in den Admin-Bereich, alle anderen ins Konto. */
export default function Start() {
  const { me } = useSession();
  if (me === undefined) return <Loading />;
  if (me === null) return <Redirect href="/anmelden" />;
  return <Redirect href={me.roles.includes('admin') ? '/admin/uebungen' : '/konto'} />;
}
