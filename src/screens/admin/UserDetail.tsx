/** One user: profile facts, this month's usage and the AI / allowance / admin controls. */
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import type { AdminStats, AdminUser, AdminUserPatch } from '@/backend/contract';
import {
  Button,
  Card,
  Chip,
  Divider,
  EmptyState,
  ListRow,
  Sheet,
  Stat,
  Tag,
  Text,
  TextField,
  fontFamilies,
  spacing,
} from '@/ui';

import { AdminPage, useAdminLayout } from './AdminPage';
import { useAdmin, type ChangeDescription } from './AdminData';
import { allowanceFor, compact, displayName, full, relative, shortDate } from './format';
import { UsageMeter } from './UsageMeter';

export const ALLOWANCE_PRESETS = [50_000, 200_000, 1_000_000] as const;
const MAX_ALLOWANCE = 100_000_000;

/** "250000", "250,000", "250k", "1.5m" → integer tokens; null when not a valid allowance. */
export function parseAllowance(input: string): number | null {
  const s = input
    .trim()
    .toLowerCase()
    .replace(/[\s,_]/g, '');
  const m = /^(\d+(?:\.\d+)?)([km]?)$/.exec(s);
  if (!m) return null;
  const n = Math.round(Number(m[1]) * (m[2] === 'k' ? 1_000 : m[2] === 'm' ? 1_000_000 : 1));
  return Number.isFinite(n) && n >= 0 && n <= MAX_ALLOWANCE ? n : null;
}

function allowanceText(limit: number | null, defaultTokens: number): string {
  return limit == null ? `${compact(defaultTokens)} (default)` : compact(limit);
}

interface Confirm {
  title: string;
  body: string;
  confirmLabel: string;
  danger: boolean;
  run: () => void;
}

export function UserDetail({ id }: { id: string }) {
  const { state, updateUser, reload, demo } = useAdmin();
  const { wide } = useAdminLayout();
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const stats: AdminStats | null = state.status === 'ready' ? state.stats : null;
  const user = stats?.users.find((u) => u.id === id) ?? null;
  const back = { label: 'Overview', fallback: '/admin' as const };

  if (!stats || !user) {
    return (
      <AdminPage back={back} narrow demo={demo} testID="admin-user-missing">
        <EmptyState
          illustration="plants"
          title="We couldn’t find that person."
          body="They may have deleted their account, or the list is out of date."
          action={{ label: 'Refresh', icon: 'refresh', onPress: reload }}
        />
      </AdminPage>
    );
  }

  const name = displayName(user);
  const save = (patch: AdminUserPatch, change: ChangeDescription) => void updateUser(user.id, patch, change);

  const setAi = (on: boolean) => {
    const run = () =>
      save(
        { aiEnabled: on },
        {
          label: on ? `AI turned on for ${name}` : `AI turned off for ${name}`,
          before: on ? 'Off' : 'On',
          after: on ? 'On' : 'Off',
        },
      );
    if (on) run();
    else
      setConfirm({
        title: `Turn AI off for ${name}?`,
        body: 'Identify, care plans, briefs and chat will fall back to Leafnote’s built-in rules for this account until you turn it back on. Their plants and notes are untouched.',
        confirmLabel: 'Turn AI off',
        danger: true,
        run,
      });
  };

  const setAdmin = (on: boolean) => {
    setConfirm({
      title: on ? `Make ${name} an admin?` : `Remove ${name}’s admin access?`,
      body: on
        ? 'Admins can see every account’s usage and change anyone’s AI access, allowance and admin status.'
        : 'They will lose access to this dashboard. Emails listed in ADMIN_EMAILS stay admins regardless.',
      confirmLabel: on ? 'Make admin' : 'Remove admin',
      danger: !on,
      run: () =>
        save(
          { isAdmin: on },
          {
            label: on ? `${name} is now an admin` : `${name} is no longer an admin`,
            before: on ? 'Member' : 'Admin',
            after: on ? 'Admin' : 'Member',
          },
        ),
    });
  };

  const setLimit = (limit: number | null) => {
    if (limit === user.aiMonthlyTokenLimit) return;
    save(
      { aiMonthlyTokenLimit: limit },
      {
        label: `Allowance updated for ${name}`,
        before: allowanceText(user.aiMonthlyTokenLimit, stats.ai.defaultMonthlyTokens),
        after: allowanceText(limit, stats.ai.defaultMonthlyTokens),
      },
    );
  };

  const profile = <ProfileFacts user={user} now={stats.generatedAt} />;
  const usage = <Usage user={user} defaultTokens={stats.ai.defaultMonthlyTokens} />;
  const controls = (
    <Card padding={spacing.lg} testID="admin-user-controls">
      <View style={styles.controls}>
        <Text variant="heading">Access</Text>
        <ListRow
          label="AI enabled"
          description={
            user.aiEnabled ? 'Uses the AI provider, within the allowance' : 'Using built-in rules only'
          }
          switchValue={user.aiEnabled}
          onSwitchChange={setAi}
          testID="admin-ai-switch"
        />
        <Divider />
        <AllowanceControl
          key={`${user.id}:${user.aiMonthlyTokenLimit}`}
          limit={user.aiMonthlyTokenLimit}
          defaultTokens={stats.ai.defaultMonthlyTokens}
          onSave={setLimit}
        />
        <Divider />
        <ListRow
          label="Admin"
          description="Can open this dashboard and change other accounts"
          switchValue={user.isAdmin}
          onSwitchChange={setAdmin}
          testID="admin-admin-switch"
        />
      </View>
    </Card>
  );

  return (
    <AdminPage
      back={back}
      title={name}
      subtitle={user.email ?? 'No email on file'}
      demo={demo}
      testID="admin-user"
    >
      {wide ? (
        <View style={styles.split}>
          <View style={styles.main}>
            {usage}
            {profile}
          </View>
          <View style={styles.aside}>{controls}</View>
        </View>
      ) : (
        <View style={styles.stack}>
          {usage}
          {controls}
          {profile}
        </View>
      )}
      <Sheet
        visible={confirm != null}
        onClose={() => setConfirm(null)}
        title={confirm?.title}
        testID="admin-confirm"
      >
        {confirm ? (
          <View style={styles.sheet}>
            <Text variant="body" tone="muted">
              {confirm.body}
            </Text>
            <View style={styles.sheetActions}>
              <Button
                label={confirm.confirmLabel}
                variant={confirm.danger ? 'danger' : 'primary'}
                onPress={() => {
                  const run = confirm.run;
                  setConfirm(null);
                  run();
                }}
                testID="admin-confirm-ok"
              />
              <Button
                label="Cancel"
                variant="secondary"
                onPress={() => setConfirm(null)}
                testID="admin-confirm-cancel"
              />
            </View>
          </View>
        ) : null}
      </Sheet>
    </AdminPage>
  );
}

function Usage({ user, defaultTokens }: { user: AdminUser; defaultTokens: number }) {
  const allowance = allowanceFor(user, defaultTokens);
  return (
    <View style={styles.block} testID="admin-user-usage">
      <Divider />
      <Text variant="overline" tone="muted" role="heading">
        This month
      </Text>
      <View style={styles.stats}>
        <Stat value={full(user.aiCallsMonth)} label="AI calls" />
        <Stat value={compact(user.tokensMonth)} label="Tokens used" />
        <Stat
          value={compact(allowance)}
          label={user.aiMonthlyTokenLimit == null ? 'Allowance (default)' : 'Allowance'}
        />
      </View>
      <UsageMeter tokens={user.tokensMonth} allowance={allowance} size="regular" testID="admin-user-meter" />
      {!user.aiEnabled ? (
        <Text variant="caption" tone="muted">
          AI is off for this account, so nothing new is counted until it’s back on.
        </Text>
      ) : null}
    </View>
  );
}

function Fact({ label, value, testID }: { label: string; value: string; testID?: string }) {
  return (
    <View style={styles.fact} accessible accessibilityLabel={`${label}: ${value}`} testID={testID}>
      <Text variant="bodySmall" tone="muted" style={styles.factLabel}>
        {label}
      </Text>
      <Text variant="bodySmall" style={styles.factValue} selectable>
        {value}
      </Text>
    </View>
  );
}

function ProfileFacts({ user, now }: { user: AdminUser; now: string }) {
  return (
    <View style={styles.block} testID="admin-user-profile">
      <Divider />
      <View style={styles.profileHead}>
        <Text variant="overline" tone="muted" role="heading">
          Profile
        </Text>
        {user.isAdmin ? <Tag label="Admin" /> : null}
      </View>
      <View>
        <Fact label="Joined" value={shortDate(user.createdAt)} />
        <Divider />
        <Fact label="Last seen" value={relative(user.lastSeenAt, now)} />
        <Divider />
        <Fact label="Plants" value={full(user.plants)} />
        <Divider />
        <Fact label="Care events logged" value={full(user.careEvents)} />
        <Divider />
        <Fact label="Tokens all time" value={full(user.tokensTotal)} />
        <Divider />
        <Fact label="User id" value={user.id} />
      </View>
    </View>
  );
}

function AllowanceControl({
  limit,
  defaultTokens,
  onSave,
}: {
  limit: number | null;
  defaultTokens: number;
  onSave: (limit: number | null) => void;
}) {
  const [draft, setDraft] = useState(limit == null ? '' : String(limit));
  const [error, setError] = useState<string | null>(null);
  const parsed = draft.trim() === '' ? null : parseAllowance(draft);
  const dirty = draft.trim() !== '' && (parsed == null || parsed !== limit);

  const submit = () => {
    if (parsed == null) {
      setError('Enter a whole number of tokens, up to 100M (e.g. 250000 or 250k).');
      return;
    }
    setError(null);
    onSave(parsed);
  };

  return (
    <View style={styles.allowance} testID="admin-allowance">
      <View style={styles.allowanceHead}>
        <Text variant="body">Monthly token allowance</Text>
        <Text variant="bodySmall" tone="muted">
          Now {allowanceText(limit, defaultTokens)}. Calls stop at the allowance and resume next month.
        </Text>
      </View>
      <View style={styles.chips} role="radiogroup" accessibilityLabel="Allowance presets">
        {ALLOWANCE_PRESETS.map((p) => (
          <Chip
            key={p}
            role="radio"
            label={compact(p)}
            accessibilityLabel={`${full(p)} tokens`}
            selected={limit === p}
            onPress={() => onSave(p)}
            testID={`admin-allowance-${p}`}
          />
        ))}
        <Chip
          role="radio"
          label={`Use default (${compact(defaultTokens)})`}
          selected={limit == null}
          onPress={() => onSave(null)}
          testID="admin-allowance-default"
        />
      </View>
      <View style={styles.custom}>
        <TextField
          label="Custom allowance (tokens)"
          value={draft}
          onChangeText={(t) => {
            setDraft(t);
            setError(null);
          }}
          onSubmitEditing={submit}
          placeholder={String(defaultTokens)}
          inputMode="numeric"
          error={error}
          containerStyle={styles.field}
          inputStyle={styles.fieldInput}
          testID="admin-allowance-input"
        />
        <Button
          label="Save"
          variant="secondary"
          onPress={submit}
          disabled={!dirty}
          style={styles.saveBtn}
          testID="admin-allowance-save"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  split: { flexDirection: 'row', gap: 48, alignItems: 'flex-start' },
  main: { flex: 1.3, gap: spacing.xxl, minWidth: 0 },
  aside: { flex: 1, minWidth: 0 },
  stack: { gap: spacing.xxl },
  block: { gap: spacing.lg },
  stats: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xxl },
  profileHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  fact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 44,
    paddingVertical: spacing.xs,
  },
  factLabel: { flex: 1 },
  factValue: {
    fontFamily: fontFamilies.sansMedium,
    fontVariant: ['tabular-nums'],
    flexShrink: 1,
    textAlign: 'right',
  },
  controls: { gap: spacing.sm },
  allowance: { gap: spacing.md, paddingVertical: spacing.sm, paddingHorizontal: spacing.xs },
  allowanceHead: { gap: 2 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  custom: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  field: { flex: 1 },
  fieldInput: { fontVariant: ['tabular-nums'] },
  saveBtn: { alignSelf: 'flex-end' },
  sheet: { gap: spacing.xl },
  sheetActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
});
