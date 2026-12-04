import { useLocalSearchParams } from 'expo-router';
import { RoutineForClient } from '../../../../../trainer/RoutineForClient.tsx';

export default function AssignRoutineScreen() {
  const { clientId } = useLocalSearchParams<{ clientId: string }>();
  return <RoutineForClient clientId={clientId} />;
}
