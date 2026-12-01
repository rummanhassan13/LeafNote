import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react-native';

import AdminAIScreen from '../../../../app/admin/ai';
import { AdminDataProvider } from '../AdminData';
import { AdminGate } from '../AdminGate';
import { applyDemoAISettings, createAISettingsFixture } from '../fixture';
import { ReceiptHost, ThemeProvider } from '@/ui';
import { getAccessToken, isBackendConfigured } from '@/backend/client/session';
import {
  AISettingsPutSchema,
  type AISettings,
  type AISettingsPut,
  type AITestResult,
} from '@/backend/contract';
import { fetchAISettings, saveAISettings, testAIConnection } from '@/backend/adminClient';

import { fixture, json } from './helpers';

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

interface Server {
  settings: AISettings;
  puts: AISettingsPut[];
  tests: unknown[];
  fetch: jest.Mock;
}

function installAIFetch(
  opts: {
    settings?: AISettings;
    get?: () => { status: number; body: unknown };
    onTest?: (body: Record<string, unknown>) => AITestResult | Promise<AITestResult>;
    warnings?: string[];
  } = {},
): Server {
  const server: Server = {
    settings: opts.settings ?? createAISettingsFixture(),
    puts: [],
    tests: [],
    fetch: jest.fn(),
  };
  server.fetch.mockImplementation(async (url: string, init: { method: string; body?: string }) => {
    if (url.startsWith('/api/admin/stats')) return json(200, fixture());
    if (url === '/api/admin/ai-settings' && init.method === 'GET') {
      const r = opts.get ? opts.get() : { status: 200, body: server.settings };
      return json(r.status, r.body);
    }
    if (url === '/api/admin/ai-settings' && init.method === 'PUT') {
      const body = AISettingsPutSchema.parse(JSON.parse(init.body ?? '{}'));
      server.puts.push(body);
      server.settings = applyDemoAISettings(server.settings, body, new Date('2026-12-01T10:00:00Z'));
      return json(200, opts.warnings ? { ...server.settings, warnings: opts.warnings } : server.settings);
    }
    if (url === '/api/admin/ai-settings/test' && init.method === 'POST') {
      const body = JSON.parse(init.body ?? '{}') as Record<string, unknown>;
      server.tests.push(body);
      const result = opts.onTest
        ? await opts.onTest(body)
        : { ok: true, provider: 'anthropic', model: 'claude-haiku-5-5', latencyMs: 640, reply: 'OK' };
      return json(200, result);
    }
    return json(404, { error: 'not found' });
  });
  (globalThis as { fetch: unknown }).fetch = server.fetch;
  return server;
}

function renderAI() {
  return render(
    <ThemeProvider scheme="light">
      <ReceiptHost>
        <AdminDataProvider>
          <AdminGate>
            <AdminAIScreen />
          </AdminGate>
        </AdminDataProvider>
      </ReceiptHost>
    </ThemeProvider>,
  );
}

beforeEach(() => {
  mockConfigured.mockReturnValue(true);
  mockToken.mockResolvedValue('token-abc');
});

describe('AI settings screen', () => {
  it('shows a skeleton, then the effective provider and where it comes from', async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((r) => (release = r));
    const server = installAIFetch();
    const base = server.fetch.getMockImplementation()!;
    server.fetch.mockImplementation(async (url: string, init: { method: string }) => {
      if (url === '/api/admin/ai-settings') await gate;
      return base(url, init);
    });
    await renderAI();
    expect(await screen.findByTestId('ai-loading')).toBeTruthy();
    await act(async () => release());
    const effective = await screen.findByTestId('ai-effective');
    expect(within(effective).getByText('Anthropic')).toBeTruthy();
    expect(within(effective).getByText('claude-haiku-5-5')).toBeTruthy();
    expect(screen.getByTestId('ai-effective-source')).toHaveTextContent('Set in the dashboard');
    expect(screen.getByTestId('ai-key-status-anthropic')).toHaveTextContent('••••x9Qa · saved in dashboard');
    expect(screen.getByTestId('ai-key-status-google')).toHaveTextContent('••••k3Zt · from environment');
    expect(screen.getByTestId('ai-key-status-openai')).toHaveTextContent('not set');
    expect(screen.getByText(/Keys are encrypted and never shown again/)).toBeTruthy();
    // Every request carried the bearer token.
    for (const [, init] of server.fetch.mock.calls) {
      expect(init.headers.authorization).toBe('Bearer token-abc');
    }
  });

  it('labels env and mock states', async () => {
    const env = createAISettingsFixture({
      saved: { provider: null, model: null, updatedAt: null, updatedBy: null },
    });
    installAIFetch({ settings: env });
    await renderAI();
    expect(await screen.findByTestId('ai-effective-source')).toHaveTextContent('From Vercel environment');
  });

  it('shows "Mock — no key" with the reason', async () => {
    const s = applyDemoAISettings(createAISettingsFixture(), { provider: 'openai' });
    installAIFetch({ settings: s });
    await renderAI();
    expect(await screen.findByTestId('ai-effective-source')).toHaveTextContent('Mock — no key');
    expect(screen.getByText(/No OpenAI API key/)).toBeTruthy();
  });

  it('is read-only for admins who cannot edit', async () => {
    installAIFetch({ settings: createAISettingsFixture({ canEdit: false }) });
    await renderAI();
    expect(await screen.findByTestId('ai-read-only')).toBeTruthy();
    expect(screen.queryByTestId('ai-key-input-anthropic')).toBeNull();
    expect(screen.queryByTestId('ai-key-remove-anthropic')).toBeNull();
    expect(screen.getByTestId('ai-save')).toBeDisabled();
    expect(screen.getByTestId('ai-test')).toBeDisabled();
    expect(screen.getByTestId('ai-provider-openai')).toBeDisabled();
  });

  it('shows the setup notice when the settings table is missing', async () => {
    installAIFetch({
      settings: createAISettingsFixture({
        canEdit: false,
        notice: 'Run supabase/migrations/0002_app_settings.sql',
      }),
    });
    await renderAI();
    expect(await screen.findByTestId('ai-notice')).toHaveTextContent(/0002_app_settings\.sql/);
  });

  it('saves a key: sends it once, then shows only the masked last 4', async () => {
    const server = installAIFetch();
    await renderAI();
    const input = await screen.findByTestId('ai-key-input-openai');
    expect(input.props.secureTextEntry).toBe(true);
    expect(screen.getByTestId('ai-key-save-openai')).toBeDisabled();
    await fireEvent.changeText(input, '  sk-proj-NEWkeyValue7777 ');
    await fireEvent.press(screen.getByTestId('ai-key-save-openai'));
    await waitFor(() => expect(server.puts).toEqual([{ keys: { openai: '  sk-proj-NEWkeyValue7777 ' } }]));
    await waitFor(() =>
      expect(screen.getByTestId('ai-key-status-openai')).toHaveTextContent('••••7777 · saved in dashboard'),
    );
    expect(screen.getByTestId('ai-key-input-openai').props.value).toBe('');
    expect(screen.queryByText(/NEWkeyValue/)).toBeNull();
    expect(await screen.findByText('OpenAI key saved')).toBeTruthy();
  });

  it('shows warnings returned by the server', async () => {
    installAIFetch({ warnings: ['This looks like an Anthropic key, not OpenAI.'] });
    await renderAI();
    await fireEvent.changeText(await screen.findByTestId('ai-key-input-openai'), 'sk-ant-wrongplace');
    await fireEvent.press(screen.getByTestId('ai-key-save-openai'));
    expect(await screen.findByTestId('ai-warnings')).toHaveTextContent(/looks like an Anthropic key/);
  });

  it('removes a saved key after confirming', async () => {
    const server = installAIFetch();
    await renderAI();
    await fireEvent.press(await screen.findByTestId('ai-key-remove-anthropic'));
    expect(screen.getByText('Remove the saved Anthropic key?')).toBeTruthy();
    expect(server.puts).toHaveLength(0);
    await fireEvent.press(screen.getByTestId('ai-confirm-ok'));
    await waitFor(() => expect(server.puts).toEqual([{ keys: { anthropic: null } }]));
    await waitFor(() => expect(screen.getByTestId('ai-key-status-anthropic')).toHaveTextContent('not set'));
    expect(screen.queryByTestId('ai-key-remove-anthropic')).toBeNull();
  });

  it('switches provider and model, and saves both', async () => {
    const server = installAIFetch();
    await renderAI();
    expect(await screen.findByTestId('ai-save')).toBeDisabled();
    await fireEvent.press(screen.getByTestId('ai-provider-google'));
    // The model field now suggests Google models, with the default selected.
    expect(screen.getByTestId('ai-model-input').props.placeholder).toBe('gemini-3.5-flash');
    await fireEvent.press(screen.getByTestId('ai-model-gemini-3.8-flash'));
    expect(screen.getByTestId('ai-model-input').props.value).toBe('gemini-3.8-flash');
    await fireEvent.press(screen.getByTestId('ai-save'));
    await waitFor(() => expect(server.puts).toEqual([{ provider: 'google', model: 'gemini-3.8-flash' }]));
    await waitFor(() =>
      expect(within(screen.getByTestId('ai-effective')).getByText('gemini-3.8-flash')).toBeTruthy(),
    );
    expect(await screen.findByText('AI settings saved')).toBeTruthy();
  });

  it('rejects a model id with spaces before saving', async () => {
    const server = installAIFetch();
    await renderAI();
    await fireEvent.changeText(await screen.findByTestId('ai-model-input'), 'claude haiku');
    await fireEvent.press(screen.getByTestId('ai-save'));
    expect(await screen.findByText(/Model ids have no spaces/)).toBeTruthy();
    expect(server.puts).toHaveLength(0);
  });

  it('"Use default" clears a custom model', async () => {
    const server = installAIFetch({
      settings: applyDemoAISettings(createAISettingsFixture(), { model: 'claude-sonnet-5-5' }),
    });
    await renderAI();
    expect((await screen.findByTestId('ai-model-input')).props.value).toBe('claude-sonnet-5-5');
    await fireEvent.press(screen.getByTestId('ai-model-default'));
    await fireEvent.press(screen.getByTestId('ai-save'));
    await waitFor(() => expect(server.puts).toEqual([{ provider: 'anthropic', model: null }]));
  });

  it('tests the connection and shows latency and reply', async () => {
    const server = installAIFetch();
    await renderAI();
    await fireEvent.press(await screen.findByTestId('ai-test'));
    const result = await screen.findByTestId('ai-test-result');
    expect(result).toHaveTextContent(/Connected · 640 ms/);
    expect(result).toHaveTextContent(/replied “OK”/);
    expect(server.tests).toEqual([{ provider: 'anthropic' }]);
  });

  it('tests the draft provider/model and shows a provider error', async () => {
    const server = installAIFetch({
      onTest: (body) => ({
        ok: false,
        provider: body.provider as 'google',
        model: String(body.model),
        latencyMs: 210,
        error: 'HTTP 401: API key not valid. Check the API key.',
      }),
    });
    await renderAI();
    await fireEvent.press(await screen.findByTestId('ai-provider-google'));
    await fireEvent.changeText(screen.getByTestId('ai-model-input'), 'gemini-3.5-flash-lite');
    await fireEvent.press(screen.getByTestId('ai-test'));
    const result = await screen.findByTestId('ai-test-result');
    expect(result).toHaveTextContent(/Couldn’t connect/);
    expect(result).toHaveTextContent(/HTTP 401: API key not valid/);
    expect(server.tests).toEqual([{ provider: 'google', model: 'gemini-3.5-flash-lite' }]);
  });

  it('shows an error with retry when loading fails', async () => {
    let fail = true;
    installAIFetch({
      get: () =>
        fail
          ? { status: 500, body: { error: 'Database unavailable.' } }
          : { status: 200, body: createAISettingsFixture() },
    });
    await renderAI();
    expect(await screen.findByText('Database unavailable.')).toBeTruthy();
    fail = false;
    await fireEvent.press(screen.getByTestId('ai-retry'));
    expect(await screen.findByTestId('ai-effective')).toBeTruthy();
  });

  it('a failed save keeps the form and says why', async () => {
    const server = installAIFetch();
    const base = server.fetch.getMockImplementation()!;
    server.fetch.mockImplementation(async (url: string, init: { method: string }) =>
      init.method === 'PUT'
        ? json(403, {
            error: 'Only admins listed in ADMIN_EMAILS can change AI settings.',
            code: 'forbidden',
          })
        : base(url, init),
    );
    await renderAI();
    await fireEvent.changeText(await screen.findByTestId('ai-key-input-openai'), 'sk-proj-abcdef123456');
    await fireEvent.press(screen.getByTestId('ai-key-save-openai'));
    expect(await screen.findByText(/Couldn’t save\. Only admins listed in ADMIN_EMAILS/)).toBeTruthy();
    expect(screen.getByTestId('ai-key-input-openai').props.value).toBe('sk-proj-abcdef123456');
    expect(screen.getByTestId('ai-key-status-openai')).toHaveTextContent('not set');
  });
});

describe('adminClient AI settings fetchers', () => {
  const getToken = async () => 'tok';
  it('validate responses and request bodies', async () => {
    const fetchImpl = jest.fn(async () => json(200, createAISettingsFixture()));
    expect((await fetchAISettings({ baseUrl: '', fetchImpl, getToken })).effective.provider).toBe(
      'anthropic',
    );
    await saveAISettings({ provider: 'mock' }, { baseUrl: '', fetchImpl, getToken });
    expect(fetchImpl).toHaveBeenLastCalledWith(
      '/api/admin/ai-settings',
      expect.objectContaining({ method: 'PUT', body: '{"provider":"mock"}' }),
    );
    await expect(saveAISettings({}, { baseUrl: '', fetchImpl, getToken })).rejects.toMatchObject({
      code: 'invalid_request',
    });
    const bad = jest.fn(async () => json(200, { effective: {} }));
    await expect(fetchAISettings({ baseUrl: '', fetchImpl: bad, getToken })).rejects.toMatchObject({
      code: 'invalid_response',
    });
    const testImpl = jest.fn(async () =>
      json(200, { ok: true, provider: 'google', model: 'm', latencyMs: 5, reply: 'OK' }),
    );
    expect(
      await testAIConnection({ provider: 'google' }, { baseUrl: '', fetchImpl: testImpl, getToken }),
    ).toMatchObject({
      ok: true,
    });
    expect(testImpl).toHaveBeenCalledWith(
      '/api/admin/ai-settings/test',
      expect.objectContaining({ method: 'POST', body: '{"provider":"google"}' }),
    );
  });
});
