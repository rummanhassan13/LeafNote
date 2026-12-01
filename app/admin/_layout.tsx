import { useCallback, useEffect, useRef } from 'react';
import { Stack, useFocusEffect } from 'expo-router';

import { AdminDataProvider, useAdmin } from '@/screens/admin/AdminData';
import { AdminGate } from '@/screens/admin/AdminGate';
import { useTheme } from '@/ui';

/**
 * Admin area (not in the tab bar; Settings links here for admins). The layout loads the stats once and
 * gates every admin route: not configured, signed out, not an admin, loading and error states.
 */
export default function AdminLayout() {
  return (
    <AdminDataProvider>
      <RecheckOnFocus />
      <AdminGate>
        <AdminStack />
      </AdminGate>
    </AdminDataProvider>
  );
}

function AdminStack() {
  const { colors } = useTheme();
  return <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: colors.paper } }} />;
}

/** Coming back from sign-in (or after being made an admin) re-checks access without a reload. */
function RecheckOnFocus() {
  const { state, reload } = useAdmin();
  const blocked = useRef(false);
  useEffect(() => {
    blocked.current = state.status === 'signed_out' || state.status === 'forbidden';
  }, [state.status]);
  useFocusEffect(
    useCallback(() => {
      if (blocked.current) reload();
    }, [reload]),
  );
  return null;
}
