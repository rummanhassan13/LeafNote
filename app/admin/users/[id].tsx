import { useLocalSearchParams } from 'expo-router';

import { UserDetail } from '@/screens/admin/UserDetail';

export default function AdminUserScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <UserDetail id={String(id ?? '')} />;
}
