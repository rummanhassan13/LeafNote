/**
 * `/admin/ai`: switch the AI provider and model and manage API keys without a redeploy. Saved values
 * override the server environment (which stays the fallback); keys are write-only (last 4 shown).
 * Only ADMIN_EMAILS admins can edit; other admins see a read-only view.
 */
import { useCallback, useEffect, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';

import {
  AIModelIdSchema,
  KEYED_PROVIDERS,
  type AIProviderId,
  type AIProviderStatus,
  type AISettings,
  type AISettingsPut,
  type AITestResult,
  type KeyedProvider,
} from '@/backend/contract';
import {
  Button,
  Card,
  Chip,
  Divider,
  Icon,
  Sheet,
  Skeleton,
  Text,
  TextField,
  fontFamilies,
  radii,
  spacing,
  useReceipts,
  useTheme,
} from '@/ui';

import { useAdmin } from './AdminData';
import { AdminPage } from './AdminPage';
import { shortDate } from './format';

type Load =
  { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; data: AISettings };

const BACK = { label: 'Overview', fallback: '/admin' as const };

const errorMessage = (e: unknown) => (e instanceof Error && e.message ? e.message : 'Something went wrong.');

export function labelOf(data: AISettings, id: AIProviderId | null): string {
  if (!id) return 'Not set';
  return data.providers.find((p) => p.id === id)?.label ?? id;
}

/** "Set in the dashboard" / "From Vercel environment" / "Mock — no key" (+ detail). */
export function effectiveSourceText(data: AISettings): string {
  const e = data.effective;
  if (e.mock) {
    if (e.chosen === 'mock')
      return e.source === 'dashboard' ? 'Mock — set in the dashboard' : 'Mock — set in the environment';
    if (e.source === 'default') return 'Mock — no provider chosen';
    return 'Mock — no key';
  }
  return e.source === 'dashboard' ? 'Set in the dashboard' : 'From Vercel environment';
}

export function keyStatusText(p: AIProviderStatus): string {
  const k = p.key;
  if (k.source === 'dashboard') return `••••${k.last4 ?? ''} · saved in dashboard`;
  const prefix = k.unreadable ? 'Saved key can’t be decrypted, paste it again · ' : '';
  if (k.source === 'env') return `${prefix}••••${k.last4 ?? ''} · from environment`;
  return k.unreadable ? 'Saved key can’t be decrypted · paste it again' : 'not set';
}

export function AISettingsScreen() {
  const { api, demo } = useAdmin();
  const [load, setLoad] = useState<Load>({ status: 'loading' });
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    const ctrl = new AbortController();
    api
      .loadAISettings(ctrl.signal)
      .then((data) => {
        if (!ctrl.signal.aborted) setLoad({ status: 'ready', data });
      })
      .catch((e: unknown) => {
        if (!ctrl.signal.aborted) setLoad({ status: 'error', message: errorMessage(e) });
      });
    return () => ctrl.abort();
  }, [api, nonce]);

  const retry = useCallback(() => {
    setLoad({ status: 'loading' });
    setNonce((n) => n + 1);
  }, []);

  return (
    <AdminPage
      back={BACK}
      title="AI"
      subtitle="Provider, model and API keys"
      narrow
      demo={demo}
      testID="ai-settings"
    >
      {load.status === 'loading' ? (
        <View
          style={styles.stack}
          accessibilityLabel="Loading AI settings"
          role={Platform.OS === 'web' ? 'status' : undefined}
          testID="ai-loading"
        >
          <Skeleton width={220} height={30} />
          <Skeleton width={300} height={14} />
          <Skeleton height={120} radius={radii.md} />
          <Skeleton height={160} radius={radii.md} />
        </View>
      ) : load.status === 'error' ? (
        <View style={styles.stack} accessibilityLiveRegion="polite" testID="ai-error">
          <Text variant="heading">AI settings didn’t load.</Text>
          <Text variant="body" tone="muted">
            {load.message}
          </Text>
          <Button label="Try again" icon="refresh" onPress={retry} style={styles.start} testID="ai-retry" />
        </View>
      ) : (
        <AISettingsBody data={load.data} onData={(data) => setLoad({ status: 'ready', data })} />
      )}
    </AdminPage>
  );
}

function AISettingsBody({ data, onData }: { data: AISettings; onData: (d: AISettings) => void }) {
  const { api } = useAdmin();
  const receipts = useReceipts();
  const [busy, setBusy] = useState(false);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [confirm, setConfirm] = useState<KeyedProvider | null>(null);

  const save = useCallback(
    async (patch: AISettingsPut, receipt: { label: string; before?: string; after?: string }) => {
      setBusy(true);
      try {
        const next = await api.saveAISettings(patch);
        onData(next);
        setWarnings(next.warnings ?? []);
        receipts.push(receipt);
        return true;
      } catch (e) {
        receipts.push({ label: `Couldn’t save. ${errorMessage(e)}`, icon: 'alert' });
        return false;
      } finally {
        setBusy(false);
      }
    },
    [api, onData, receipts],
  );

  const editable = data.canEdit;
  const keyed = KEYED_PROVIDERS.map((id) => data.providers.find((p) => p.id === id)).filter(
    (p): p is AIProviderStatus => p != null,
  );
  const confirming = confirm ? data.providers.find((p) => p.id === confirm) : null;

  return (
    <View style={styles.body}>
      <Effective data={data} />

      {data.notice ? (
        <Card variant="clay" testID="ai-notice">
          <View style={styles.row}>
            <NoteIcon name="alert" tone="clay" />
            <Text variant="bodySmall" style={styles.flex}>
              {data.notice}
            </Text>
          </View>
        </Card>
      ) : !editable ? (
        <Card variant="water" testID="ai-read-only">
          <View style={styles.row}>
            <NoteIcon name="info" tone="water" />
            <Text variant="bodySmall" style={styles.flex}>
              View only. AI settings can be changed by the admins listed in the server’s ADMIN_EMAILS.
            </Text>
          </View>
        </Card>
      ) : null}

      <ProviderModel
        key={`${data.saved.provider}:${data.saved.model}:${data.saved.updatedAt}`}
        data={data}
        busy={busy}
        onSave={save}
      />

      <View style={styles.section} testID="ai-keys">
        <Divider />
        <View style={styles.sectionHead}>
          <Text variant="heading">API keys</Text>
          <Text variant="bodySmall" tone="muted">
            Keys are encrypted and never shown again. A key saved here is used instead of the one in the
            server environment; remove it to fall back.
          </Text>
        </View>
        {warnings.length ? (
          <View style={styles.warnings} accessibilityLiveRegion="polite" testID="ai-warnings">
            {warnings.map((w) => (
              <View key={w} style={styles.row}>
                <NoteIcon name="alert" tone="clay" />
                <Text variant="bodySmall" tone="clay" style={styles.flex}>
                  {w}
                </Text>
              </View>
            ))}
          </View>
        ) : null}
        <View>
          {keyed.map((p, i) => (
            <View key={p.id}>
              {i > 0 ? <Divider /> : null}
              <KeyRow
                key={`${p.id}:${p.key.updatedAt}:${p.key.source}`}
                provider={p}
                editable={editable}
                busy={busy}
                onSave={(value) =>
                  save(
                    { keys: { [p.id]: value } },
                    { label: `${p.label} key saved`, after: `••••${value.trim().slice(-4)}` },
                  )
                }
                onRemove={() => setConfirm(p.id as KeyedProvider)}
              />
            </View>
          ))}
        </View>
      </View>

      <Sheet
        visible={confirming != null}
        onClose={() => setConfirm(null)}
        title={confirming ? `Remove the saved ${confirming.label} key?` : undefined}
        testID="ai-confirm"
      >
        {confirming ? (
          <View style={styles.sheet}>
            <Text variant="body" tone="muted">
              {confirming.keyEnv
                ? `The server falls back to ${confirming.keyEnv} if it is set; otherwise ${confirming.label} can’t be used until a key is saved again.`
                : 'The key is deleted from the database.'}
            </Text>
            <View style={styles.actions}>
              <Button
                label="Remove key"
                variant="danger"
                onPress={() => {
                  const p = confirming;
                  setConfirm(null);
                  void save({ keys: { [p.id]: null } }, { label: `${p.label} key removed` });
                }}
                testID="ai-confirm-ok"
              />
              <Button
                label="Cancel"
                variant="secondary"
                onPress={() => setConfirm(null)}
                testID="ai-confirm-cancel"
              />
            </View>
          </View>
        ) : null}
      </Sheet>
    </View>
  );
}

function NoteIcon({ name, tone }: { name: 'alert' | 'info'; tone: 'clay' | 'water' }) {
  const { colors } = useTheme();
  return <Icon name={name} size={18} color={tone === 'clay' ? colors.clayInk : colors.waterInk} />;
}

/** "In use now": provider (Fraunces), model, and where it comes from. */
function Effective({ data }: { data: AISettings }) {
  const { colors } = useTheme();
  const e = data.effective;
  const title = e.mock ? 'Mock' : labelOf(data, e.provider);
  const detail = e.mock
    ? (e.reason ?? 'Leafnote’s built-in rules answer instead of a model.')
    : [
        e.modelSource === 'default'
          ? 'default model'
          : e.modelSource === 'dashboard'
            ? 'model set here'
            : 'model from environment',
        e.keySource === 'dashboard' ? 'key saved here' : 'key from environment',
      ].join(' · ');
  return (
    <View
      style={styles.effective}
      testID="ai-effective"
      accessible
      accessibilityLabel={`In use: ${title}, ${e.model}. ${effectiveSourceText(data)}. ${detail}`}
    >
      <Text variant="overline" tone="muted">
        In use now
      </Text>
      <View style={styles.effectiveHead}>
        <Text variant="title">{title}</Text>
        {!e.mock ? (
          <Text variant="body" style={styles.mono} selectable>
            {e.model}
          </Text>
        ) : null}
      </View>
      <View style={styles.row}>
        <View style={[styles.dot, { backgroundColor: e.mock ? colors.clay : colors.moss }]} />
        <Text variant="label" tone={e.mock ? 'clay' : 'moss'} testID="ai-effective-source">
          {effectiveSourceText(data)}
        </Text>
      </View>
      <Text variant="bodySmall" tone="muted">
        {detail}
      </Text>
      <Text variant="caption" tone="subtle">
        {data.saved.updatedAt
          ? `Last changed ${shortDate(data.saved.updatedAt)}${data.saved.updatedBy ? ` by ${data.saved.updatedBy}` : ''}. `
          : ''}
        Changes reach every server within 30 seconds.
      </Text>
    </View>
  );
}

function ProviderModel({
  data,
  busy,
  onSave,
}: {
  data: AISettings;
  busy: boolean;
  onSave: (
    patch: AISettingsPut,
    receipt: { label: string; before?: string; after?: string },
  ) => Promise<boolean>;
}) {
  const { api } = useAdmin();
  const editable = data.canEdit;
  const [provider, setProvider] = useState<AIProviderId | null>(data.saved.provider);
  const [model, setModel] = useState(data.saved.model ?? '');
  const [modelError, setModelError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<AITestResult | null>(null);

  // The provider the model applies to: the draft, else the environment's.
  const target = provider ?? data.env.provider;
  const targetInfo = target ? data.providers.find((p) => p.id === target) : undefined;
  const showModel = target != null && target !== 'mock';
  const modelValue = model.trim() || null;
  const dirty = provider !== data.saved.provider || modelValue !== data.saved.model;

  const pick = (p: AIProviderId | null) => {
    setProvider(p);
    setModel(p === data.saved.provider ? (data.saved.model ?? '') : '');
    setModelError(null);
    setResult(null);
  };

  const describe = (p: AIProviderId | null, m: string | null) =>
    p === null ? 'Environment' : p === 'mock' ? 'Mock' : `${labelOf(data, p)} · ${m ?? 'default model'}`;

  const submit = async () => {
    if (modelValue && showModel) {
      const parsed = AIModelIdSchema.safeParse(modelValue);
      if (!parsed.success) {
        setModelError(parsed.error.issues[0]?.message ?? 'Invalid model id.');
        return;
      }
    }
    setModelError(null);
    await onSave(
      { provider, model: showModel ? modelValue : null },
      {
        label: 'AI settings saved',
        before: describe(data.saved.provider, data.saved.model),
        after: describe(provider, showModel ? modelValue : null),
      },
    );
  };

  const test = async () => {
    setTesting(true);
    setResult(null);
    try {
      setResult(
        await api.testAI({
          ...(target ? { provider: target } : {}),
          ...(showModel && modelValue ? { model: modelValue } : {}),
        }),
      );
    } catch (e) {
      setResult({
        ok: false,
        provider: target ?? 'mock',
        model: modelValue ?? '',
        latencyMs: 0,
        error: errorMessage(e),
      });
    } finally {
      setTesting(false);
    }
  };

  const choices = data.providers;
  const envLabel = data.env.provider ? labelOf(data, data.env.provider) : 'not set';

  return (
    <View style={styles.section} testID="ai-provider-model">
      <Divider />
      <View style={styles.sectionHead}>
        <Text variant="heading">Provider and model</Text>
        <Text variant="bodySmall" tone="muted">
          Saved here, these override AI_PROVIDER and AI_MODEL in the server environment.
        </Text>
      </View>

      <View style={styles.chips} role="radiogroup" accessibilityLabel="AI provider">
        {choices.map((p) => (
          <Chip
            key={p.id}
            role="radio"
            label={p.label}
            selected={provider === p.id}
            disabled={!editable}
            onPress={() => pick(p.id)}
            testID={`ai-provider-${p.id}`}
          />
        ))}
        <Chip
          role="radio"
          label={`Use environment (${envLabel})`}
          selected={provider === null}
          disabled={!editable}
          onPress={() => pick(null)}
          testID="ai-provider-env"
        />
      </View>

      {showModel && targetInfo ? (
        <View style={styles.model}>
          <TextField
            label="Model"
            value={model}
            onChangeText={(t) => {
              setModel(t);
              setModelError(null);
            }}
            placeholder={targetInfo.defaultModel}
            helper={`Empty uses ${provider === null && data.env.model ? `AI_MODEL (${data.env.model})` : `the default, ${targetInfo.defaultModel}`}. Any model id the provider accepts works.`}
            error={modelError}
            editable={editable}
            autoCapitalize="none"
            autoCorrect={false}
            inputStyle={styles.mono}
            testID="ai-model-input"
          />
          {editable ? (
            <View style={styles.chips} accessibilityLabel="Suggested models">
              <Chip
                label={`Use default (${targetInfo.defaultModel})`}
                selected={!modelValue}
                onPress={() => {
                  setModel('');
                  setModelError(null);
                }}
                testID="ai-model-default"
              />
              {targetInfo.suggestedModels
                .filter((m) => m !== targetInfo.defaultModel)
                .map((m) => (
                  <Chip
                    key={m}
                    label={m}
                    selected={modelValue === m}
                    onPress={() => {
                      setModel(m);
                      setModelError(null);
                    }}
                    testID={`ai-model-${m}`}
                  />
                ))}
            </View>
          ) : null}
        </View>
      ) : (
        <Text variant="bodySmall" tone="muted">
          {target === 'mock'
            ? 'The mock answers with Leafnote’s built-in rules: no model, no key, no cost.'
            : 'No provider is set in the environment either, so the mock answers.'}
        </Text>
      )}

      <View style={styles.actions}>
        <Button
          label="Save"
          onPress={() => void submit()}
          disabled={!editable || !dirty || busy}
          loading={busy && dirty}
          testID="ai-save"
        />
        <Button
          label="Test connection"
          variant="secondary"
          icon="refresh"
          onPress={() => void test()}
          disabled={!editable || testing}
          loading={testing}
          testID="ai-test"
        />
      </View>
      {result ? <TestResult result={result} label={labelOf(data, result.provider)} /> : null}
    </View>
  );
}

function TestResult({ result, label }: { result: AITestResult; label: string }) {
  const { colors } = useTheme();
  return (
    <View
      style={[styles.result, { borderColor: result.ok ? colors.moss : colors.clay }]}
      accessibilityLiveRegion="polite"
      aria-live="polite"
      testID="ai-test-result"
    >
      <View style={styles.row}>
        <Icon
          name={result.ok ? 'check' : 'alert'}
          size={18}
          color={result.ok ? colors.mossInk : colors.clayInk}
        />
        <Text variant="label" tone={result.ok ? 'moss' : 'clay'}>
          {result.ok ? `Connected · ${result.latencyMs} ms` : 'Couldn’t connect'}
        </Text>
      </View>
      <Text variant="bodySmall" tone="muted">
        {label}
        {result.model && result.provider !== 'mock' ? ` · ${result.model}` : ''}
        {result.ok ? ` · replied “${result.reply ?? ''}”` : ''}
      </Text>
      {!result.ok && result.error ? (
        <Text variant="bodySmall" selectable>
          {result.error}
        </Text>
      ) : null}
    </View>
  );
}

function KeyRow({
  provider: p,
  editable,
  busy,
  onSave,
  onRemove,
}: {
  provider: AIProviderStatus;
  editable: boolean;
  busy: boolean;
  onSave: (value: string) => Promise<boolean>;
  onRemove: () => void;
}) {
  const [draft, setDraft] = useState('');
  const removable = p.key.source === 'dashboard' || p.key.unreadable;
  const status = keyStatusText(p);
  return (
    <View style={styles.keyRow} testID={`ai-key-${p.id}`}>
      <View style={styles.keyHead}>
        <Text variant="body" style={styles.keyLabel}>
          {p.label}
        </Text>
        <Text
          variant="bodySmall"
          tone={p.key.unreadable ? 'clay' : p.key.source ? 'muted' : 'subtle'}
          style={styles.mono}
          testID={`ai-key-status-${p.id}`}
        >
          {status}
        </Text>
      </View>
      {p.key.source === 'env' && p.keyEnv ? (
        <Text variant="caption" tone="subtle">
          {p.keyEnv}
        </Text>
      ) : null}
      {editable ? (
        <View style={styles.keyEdit}>
          <TextField
            label={`New ${p.label} API key`}
            hideLabel
            value={draft}
            onChangeText={setDraft}
            placeholder={p.key.source ? 'Paste a new key' : 'Paste a key'}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="off"
            containerStyle={styles.flex}
            testID={`ai-key-input-${p.id}`}
          />
          <Button
            label="Save"
            variant="secondary"
            size="sm"
            disabled={!draft.trim() || busy}
            onPress={async () => {
              if (await onSave(draft)) setDraft('');
            }}
            testID={`ai-key-save-${p.id}`}
          />
          {removable ? (
            <Button
              label="Remove"
              variant="ghost"
              size="sm"
              disabled={busy}
              onPress={onRemove}
              accessibilityLabel={`Remove the saved ${p.label} key`}
              testID={`ai-key-remove-${p.id}`}
            />
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.xxl },
  stack: { gap: spacing.lg },
  start: { alignSelf: 'flex-start' },
  section: { gap: spacing.lg },
  sectionHead: { gap: spacing.xxs, paddingTop: spacing.sm },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  flex: { flex: 1 },
  effective: { gap: spacing.xs },
  effectiveHead: { flexDirection: 'row', alignItems: 'baseline', flexWrap: 'wrap', columnGap: spacing.md },
  dot: { width: 8, height: 8, borderRadius: 4 },
  mono: { fontFamily: Platform.select({ ios: 'Menlo', android: 'monospace', default: 'monospace' }) },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  model: { gap: spacing.md },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  result: { gap: spacing.xxs, borderLeftWidth: 2, paddingLeft: spacing.md, paddingVertical: spacing.xs },
  warnings: { gap: spacing.sm },
  keyRow: { gap: spacing.sm, paddingVertical: spacing.md },
  keyHead: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.sm,
  },
  keyLabel: { fontFamily: fontFamilies.sansMedium },
  keyEdit: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  sheet: { gap: spacing.xl },
});
