import type { ReactNode } from 'react';

import { useAdmin } from './AdminData';
import { AdminError, AdminForbidden, AdminLoading, AdminNotConfigured, AdminSignedOut } from './AdminStates';

/** Renders the admin area only once stats loaded for an admin; otherwise the matching state screen. */
export function AdminGate({ children }: { children: ReactNode }) {
  const { state, reload } = useAdmin();
  switch (state.status) {
    case 'not_configured':
      return <AdminNotConfigured where={state.where} />;
    case 'signed_out':
      return <AdminSignedOut />;
    case 'forbidden':
      return <AdminForbidden />;
    case 'error':
      return <AdminError message={state.message} onRetry={reload} />;
    case 'loading':
      return <AdminLoading />;
    case 'ready':
      return <>{children}</>;
  }
}
