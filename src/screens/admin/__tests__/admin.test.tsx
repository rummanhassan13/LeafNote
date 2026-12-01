import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

import AdminOverview from '../../../../app/admin/index';
import { AdminDataProvider } from '../AdminData';
import { AdminGate } from '../AdminGate';
import { displayName, filterAndSortUsers } from '../format';
import { UserDetail } from '../UserDetail';
import { ReceiptHost, ThemeProvider } from '@/ui';
import { getAccessToken, isBackendConfigured } from '@/backend/client/session';

import { fixture, installFetch } from './helpers';

jest.mock('@/ai/fetch', () => ({ getApiBaseUrl: () => '' }));
jest.mock('@/backend/client/session', () => ({
  getAccessToken: jest.fn(),
  isBackendConfigured: jest.fn(),
}));
jest.mock('expo-router', () => ({
  router: { push: jest.fn(), replace: jest.fn(), back: jest.fn(), canGoBack: () => false },
}));

const mockToken = getAccessToken as jest.Mock;
const mockConfigured = isBackendConfigured as jest.Mock;

function renderAdmin(children = <AdminOverview />) {
  return render(
    <ThemeProvider scheme="light">
      <ReceiptHost>
        <AdminDataProvider>
          <AdminGate>{children}</AdminGate>
        </AdminDataProvider>
      </ReceiptHost>
    </ThemeProvider>,
  );
}

beforeEach(() => {
  mockConfigured.mockReturnValue(true);
  mockToken.mockResolvedValue('token-abc');
});

describe('admin gate states', () => {
  it('explains how to enable accounts when the backend is not configured', async () => {
    mockConfigured.mockReturnValue(false);
    const { fetch } = installFetch({});
    await renderAdmin();
    expect(screen.getByTestId('admin-not-configured')).toBeTruthy();
    expect(screen.getByText('EXPO_PUBLIC_SUPABASE_URL')).toBeTruthy();
    expect(screen.getByText('ADMIN_EMAILS')).toBeTruthy();
    expect(fetch).not.toHaveBeenCalled();
  });

  it('asks to sign in when there is no session', async () => {
    mockToken.mockResolvedValue(null);
    installFetch({});
    await renderAdmin();
    expect(await screen.findByTestId('admin-signed-out')).toBeTruthy();
    expect(screen.getByText('Sign in as an admin')).toBeTruthy();
  });

  it('asks to sign in on a 401', async () => {
    installFetch({ stats: () => ({ status: 401, body: { error: 'Sign in', code: 'auth_required' } }) });
    await renderAdmin();
    expect(await screen.findByTestId('admin-signed-out')).toBeTruthy();
  });

  it('explains how admins are set on a 403', async () => {
    installFetch({ stats: () => ({ status: 403, body: { error: 'Admins only', code: 'forbidden' } }) });
    await renderAdmin();
    expect(await screen.findByText('This account isn’t an admin.')).toBeTruthy();
    expect(screen.getByText(/ADMIN_EMAILS/)).toBeTruthy();
    expect(screen.getByText(/profiles\.is_admin/)).toBeTruthy();
  });

  it('shows a server-side not-configured state on a 503', async () => {
    installFetch({ stats: () => ({ status: 503, body: { error: 'Missing env', code: 'not_configured' } }) });
    await renderAdmin();
    expect(await screen.findByTestId('admin-not-configured')).toBeTruthy();
    expect(screen.getByText('SUPABASE_SECRET_KEY')).toBeTruthy();
  });

  it('shows an error with retry for an invalid payload, then recovers', async () => {
    let calls = 0;
    const data = fixture();
    installFetch({
      stats: () =>
        ++calls === 1 ? { status: 200, body: { ...data, users: 'nope' } } : { status: 200, body: data },
    });
    await renderAdmin();
    expect(await screen.findByTestId('admin-error')).toBeTruthy();
    expect(screen.getByTestId('admin-error-message').props.children).toMatch(/unexpected shape/);
    await fireEvent.press(screen.getByTestId('admin-retry'));
    expect(await screen.findByTestId('admin-overview')).toBeTruthy();
  });

  it('renders the overview with headline figures, AI config, chart, models and users', async () => {
    const { fetch, data } = installFetch({});
    await renderAdmin();
    expect(await screen.findByTestId('admin-overview')).toBeTruthy();
    expect(screen.getByTestId('admin-stat-users').props.accessibilityLabel).toBe(
      `Users: ${data.totals.users}`,
    );
    expect(screen.getByTestId('admin-ai-config').props.accessibilityLabel).toMatch(/gemini-3\.5-flash/);
    expect(screen.getByTestId('admin-chart')).toBeTruthy();
    expect(screen.getByTestId('admin-models')).toBeTruthy();
    expect(fetch.mock.calls[0][1].headers.authorization).toBe('Bearer token-abc');
  });

  it('warns when the server runs on the mock', async () => {
    const data = fixture();
    installFetch({ data: { ...data, ai: { ...data.ai, provider: 'mock', model: 'mock', mock: true } } });
    await renderAdmin();
    expect(await screen.findByTestId('admin-ai-mock')).toBeTruthy();
  });

  it('the chart shows a day’s values on focus and has a table view', async () => {
    const { data } = installFetch({});
    await renderAdmin();
    await screen.findByTestId('admin-overview');
    const day = data.daily[data.daily.length - 1];
    await fireEvent(screen.getByTestId('admin-chart-plot'), 'layout', {
      nativeEvent: { layout: { width: 800, height: 300, x: 0, y: 0 } },
    });
    await fireEvent(screen.getByTestId(`admin-chart-day-${day.day}`), 'focus');
    const readout = screen.getByTestId('admin-chart-readout');
    expect(within(readout).getByText(String(day.aiCalls))).toBeTruthy();
    await fireEvent.press(screen.getByTestId('admin-chart-table-toggle'));
    expect(screen.getByTestId('admin-chart-table')).toBeTruthy();
  });
});

describe('users table', () => {
  it('searches by email and name', async () => {
    const { data } = installFetch({});
    await renderAdmin();
    await screen.findByTestId('admin-overview');
    expect(screen.getByTestId('admin-user-count').props.children).toBe(`${data.users.length} users`);
    const target = data.users[4];
    await fireEvent.changeText(screen.getByTestId('admin-user-search'), target.email!.toUpperCase());
    expect(screen.getByTestId(`admin-user-${target.id}`)).toBeTruthy();
    expect(screen.queryByTestId(`admin-user-${data.users[5].id}`)).toBeNull();
    await fireEvent.changeText(screen.getByTestId('admin-user-search'), 'zzz-nobody');
    expect(screen.getByTestId('admin-users-empty')).toBeTruthy();
  });

  it('sorts by joined, last seen and tokens', async () => {
    const { data } = installFetch({});
    await renderAdmin();
    await screen.findByTestId('admin-overview');
    const order = () =>
      screen.getAllByTestId(/^admin-user-u_/).map((n) => n.props.testID.replace('admin-user-', ''));
    expect(order()).toEqual(filterAndSortUsers(data.users, '', 'joined').map((u) => u.id));
    await fireEvent.press(within(screen.getByTestId('admin-user-sort')).getByTestId('segment-tokens'));
    const byTokens = filterAndSortUsers(data.users, '', 'tokens');
    expect(order()).toEqual(byTokens.map((u) => u.id));
    expect(byTokens[0].tokensMonth).toBeGreaterThanOrEqual(byTokens[1].tokensMonth);
    await fireEvent.press(within(screen.getByTestId('admin-user-sort')).getByTestId('segment-lastSeen'));
    expect(order()).toEqual(filterAndSortUsers(data.users, '', 'lastSeen').map((u) => u.id));
  });

  it('opens a user on press', async () => {
    const { data } = installFetch({});
    const { router } = jest.requireMock('expo-router') as { router: { push: jest.Mock } };
    await renderAdmin();
    await screen.findByTestId('admin-overview');
    await fireEvent.press(screen.getByTestId(`admin-user-${data.users[0].id}`));
    expect(router.push).toHaveBeenCalledWith({
      pathname: '/admin/users/[id]',
      params: { id: data.users[0].id },
    });
  });
});

describe('user detail', () => {
  function deferred<T>() {
    let resolve!: (v: T) => void;
    const promise = new Promise<T>((r) => (resolve = r));
    return { promise, resolve };
  }

  it('applies an allowance preset optimistically, then keeps the server value', async () => {
    const data = fixture();
    const user = data.users.find((u) => u.aiMonthlyTokenLimit == null)!;
    const pending = deferred<{ status: number; body: unknown }>();
    const { fetch } = installFetch({ data, onPatch: () => pending.promise });
    await renderAdmin(<UserDetail id={user.id} />);
    expect(await screen.findByText(displayName(user))).toBeTruthy();

    await fireEvent.press(screen.getByTestId('admin-allowance-1000000'));
    // Optimistic: selected before the server answers.
    expect(screen.getByTestId('admin-allowance-1000000').props.accessibilityState.selected).toBe(true);
    const patchCall = fetch.mock.calls.find((c) => c[1].method === 'PATCH')!;
    expect(patchCall[0]).toBe(`/api/admin/users/${user.id}`);
    expect(JSON.parse(patchCall[1].body!)).toEqual({ aiMonthlyTokenLimit: 1_000_000 });

    await act(async () =>
      pending.resolve({ status: 200, body: { ...user, aiMonthlyTokenLimit: 1_000_000 } }),
    );
    expect(await screen.findByText(`Allowance updated for ${displayName(user)}`)).toBeTruthy();
    expect(screen.getByTestId('admin-allowance-1000000').props.accessibilityState.selected).toBe(true);
  });

  it('rolls back and says so when the PATCH fails', async () => {
    const data = fixture();
    const user = data.users.find((u) => u.aiMonthlyTokenLimit == null)!;
    const pending = deferred<{ status: number; body: unknown }>();
    installFetch({ data, onPatch: () => pending.promise });
    await renderAdmin(<UserDetail id={user.id} />);
    await screen.findByText(displayName(user));

    await fireEvent.press(screen.getByTestId('admin-allowance-50000'));
    expect(screen.getByTestId('admin-allowance-50000').props.accessibilityState.selected).toBe(true);
    await act(async () => pending.resolve({ status: 500, body: { error: 'Database unavailable.' } }));
    expect(await screen.findByText('Couldn’t save. Database unavailable.')).toBeTruthy();
    expect(screen.getByTestId('admin-allowance-50000').props.accessibilityState.selected).toBe(false);
    expect(screen.getByTestId('admin-allowance-default').props.accessibilityState.selected).toBe(true);
  });

  it('confirms before turning AI off, and Cancel changes nothing', async () => {
    const data = fixture();
    const user = data.users.find((u) => u.aiEnabled)!;
    const { fetch } = installFetch({ data });
    await renderAdmin(<UserDetail id={user.id} />);
    await screen.findByText(displayName(user));

    await fireEvent.press(screen.getByTestId('admin-ai-switch'));
    expect(screen.getByText(`Turn AI off for ${displayName(user)}?`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('admin-confirm-cancel'));
    expect(fetch.mock.calls.some((c) => c[1].method === 'PATCH')).toBe(false);
    expect(screen.getByTestId('admin-ai-switch').props.accessibilityState.checked).toBe(true);

    await fireEvent.press(screen.getByTestId('admin-ai-switch'));
    await fireEvent.press(screen.getByTestId('admin-confirm-ok'));
    await waitFor(() =>
      expect(screen.getByTestId('admin-ai-switch').props.accessibilityState.checked).toBe(false),
    );
    const patch = fetch.mock.calls.find((c) => c[1].method === 'PATCH')!;
    expect(JSON.parse(patch[1].body!)).toEqual({ aiEnabled: false });
    expect(await screen.findByText(`AI turned off for ${displayName(user)}`)).toBeTruthy();
  });

  it('confirms admin changes and validates a custom allowance', async () => {
    const data = fixture();
    const user = data.users.find((u) => !u.isAdmin)!;
    const { fetch } = installFetch({ data });
    await renderAdmin(<UserDetail id={user.id} />);
    await screen.findByText(displayName(user));

    await fireEvent.press(screen.getByTestId('admin-admin-switch'));
    expect(screen.getByText(`Make ${displayName(user)} an admin?`)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('admin-confirm-ok'));
    await waitFor(() =>
      expect(screen.getByTestId('admin-admin-switch').props.accessibilityState.checked).toBe(true),
    );

    await fireEvent.changeText(screen.getByTestId('admin-allowance-input'), 'lots');
    await fireEvent.press(screen.getByTestId('admin-allowance-save'));
    expect(screen.getByText(/Enter a whole number of tokens/)).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('admin-allowance-input'), '250k');
    await fireEvent.press(screen.getByTestId('admin-allowance-save'));
    await waitFor(() =>
      expect(
        fetch.mock.calls.some(
          (c) => c[1].method === 'PATCH' && c[1].body === JSON.stringify({ aiMonthlyTokenLimit: 250_000 }),
        ),
      ).toBe(true),
    );
  });
});
