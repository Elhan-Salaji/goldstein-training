import { useLocalSearchParams } from 'expo-router';
import { RoutineForClient } from '../../../../../trainer/RoutineForClient.tsx';

export default function EditAssignedRoutineScreen() {
  const { clientId, routineId } = useLocalSearchParams<{ clientId: string; routineId: string }>();
  return <RoutineForClient clientId={clientId} routineId={routineId} />;
}
