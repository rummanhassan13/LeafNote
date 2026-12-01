/** Users ledger: search by email/name, sort by joined / last seen / tokens, tap through to a user. */
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';
import { router } from 'expo-router';

import type { AdminUser } from '@/backend/contract';
import {
  Badge,
  Button,
  Divider,
  Icon,
  SegmentedControl,
  Tag,
  Text,
  TextField,
  Touchable,
  fontFamilies,
  radii,
  spacing,
  useTheme,
} from '@/ui';

import {
  allowanceFor,
  displayName,
  filterAndSortUsers,
  full,
  relative,
  shortDate,
  type UserSort,
} from './format';
import { UsageMeter } from './UsageMeter';

const PAGE = 50;

export function openUser(id: string) {
  router.push({ pathname: '/admin/users/[id]', params: { id } });
}

export function AiStatus({ on }: { on: boolean }) {
  return on ? (
    <Badge label="AI on" tone="moss" icon="check" />
  ) : (
    <Badge label="AI off" tone="neutral" icon="close" />
  );
}

interface UsersTableProps {
  users: AdminUser[];
  defaultTokens: number;
  now: string;
  wide: boolean;
}

export function UsersTable({ users, defaultTokens, now, wide }: UsersTableProps) {
  const [query, setQuery] = useState('');
  const [sort, setSort] = useState<UserSort>('joined');
  const [limit, setLimit] = useState(PAGE);
  const rows = filterAndSortUsers(users, query, sort);
  const shown = rows.slice(0, limit);

  return (
    <View style={styles.wrap} testID="admin-users">
      <View style={[styles.controls, wide && styles.controlsWide]}>
        <TextField
          label="Search users"
          hideLabel
          placeholder="Search by email or name"
          value={query}
          onChangeText={(t) => {
            setQuery(t);
            setLimit(PAGE);
          }}
          autoCapitalize="none"
          autoCorrect={false}
          inputMode="email"
          containerStyle={wide ? styles.searchWide : null}
          testID="admin-user-search"
        />
        <SegmentedControl
          accessibilityLabel="Sort users by"
          options={[
            { value: 'joined', label: 'Joined', accessibilityLabel: 'Sort by joined, newest first' },
            {
              value: 'lastSeen',
              label: 'Last seen',
              accessibilityLabel: 'Sort by last seen, most recent first',
            },
            { value: 'tokens', label: 'Tokens', accessibilityLabel: 'Sort by tokens this month, most first' },
          ]}
          value={sort}
          onChange={setSort}
          style={wide ? styles.sortWide : null}
          testID="admin-user-sort"
        />
      </View>
      <Text variant="caption" tone="subtle" testID="admin-user-count" accessibilityLiveRegion="polite">
        {query.trim()
          ? `${rows.length} of ${users.length} ${users.length === 1 ? 'user' : 'users'} match “${query.trim()}”`
          : `${users.length} ${users.length === 1 ? 'user' : 'users'}`}
      </Text>

      {rows.length === 0 ? (
        <Text variant="body" tone="muted" style={styles.empty} testID="admin-users-empty">
          No one matches that. Try part of an email address.
        </Text>
      ) : (
        <View role="table" accessibilityLabel="Users">
          {wide ? <HeaderRow /> : null}
          <Divider />
          {shown.map((u) => (
            <View key={u.id}>
              {wide ? (
                <WideRow user={u} defaultTokens={defaultTokens} now={now} />
              ) : (
                <CompactRow user={u} defaultTokens={defaultTokens} now={now} />
              )}
              <Divider />
            </View>
          ))}
        </View>
      )}
      {rows.length > shown.length ? (
        <Button
          label={`Show ${Math.min(PAGE, rows.length - shown.length)} more`}
          variant="secondary"
          size="sm"
          onPress={() => setLimit((l) => l + PAGE)}
          testID="admin-users-more"
        />
      ) : null}
    </View>
  );
}

const COLS = {
  user: { flex: 2.6 },
  joined: { flex: 1.1 },
  seen: { flex: 1.1 },
  plants: { flex: 0.6 },
  calls: { flex: 0.8 },
  tokens: { flex: 1.8 },
  ai: { width: 84 },
} as const;

function HeaderRow() {
  const h = (label: string, style: object, align: 'left' | 'right' = 'left') => (
    <Text variant="caption" tone="muted" role="columnheader" style={[style, { textAlign: align }]}>
      {label}
    </Text>
  );
  return (
    <View role="row" style={[styles.row, styles.header]}>
      {h('User', COLS.user)}
      {h('Joined', COLS.joined)}
      {h('Last seen', COLS.seen)}
      {h('Plants', COLS.plants, 'right')}
      {h('AI calls', COLS.calls, 'right')}
      {h('Tokens this month', COLS.tokens)}
      {h('AI', COLS.ai)}
      <View style={styles.chev} />
    </View>
  );
}

interface RowProps {
  user: AdminUser;
  defaultTokens: number;
  now: string;
}

function rowLabel(u: AdminUser, allowance: number, now: string) {
  return [
    displayName(u),
    u.email,
    u.isAdmin ? 'admin' : null,
    `joined ${shortDate(u.createdAt)}`,
    `last seen ${relative(u.lastSeenAt, now).toLowerCase()}`,
    `${u.plants} plants`,
    `${u.aiCallsMonth} AI calls this month`,
    `${full(u.tokensMonth)} of ${full(allowance)} tokens`,
    u.aiEnabled ? 'AI on' : 'AI off',
  ]
    .filter(Boolean)
    .join(', ');
}

function Who({ user }: { user: AdminUser }) {
  return (
    <View style={styles.who}>
      <View style={styles.nameRow}>
        <Text variant="bodySmall" style={styles.name} numberOfLines={1}>
          {displayName(user)}
        </Text>
        {user.isAdmin ? <Tag label="Admin" /> : null}
      </View>
      <Text variant="caption" tone="muted" numberOfLines={1}>
        {user.email ?? 'No email'}
      </Text>
    </View>
  );
}

function RowShell({ user, label, children }: { user: AdminUser; label: string; children: ReactNode }) {
  const { colors } = useTheme();
  return (
    <Touchable
      role="link"
      accessibilityLabel={label}
      accessibilityHint="Opens the user’s page"
      onPress={() => openUser(user.id)}
      focusRadius={radii.sm}
      hitSlop={0}
      testID={`admin-user-${user.id}`}
      style={({ pressed }) => [styles.rowTouch, pressed && { backgroundColor: colors.paperSunken }]}
    >
      {children}
    </Touchable>
  );
}

function WideRow({ user: u, defaultTokens, now }: RowProps) {
  const { colors } = useTheme();
  const allowance = allowanceFor(u, defaultTokens);
  return (
    <RowShell user={u} label={rowLabel(u, allowance, now)}>
      <View style={styles.row}>
        <View style={COLS.user}>
          <Who user={u} />
        </View>
        <Text variant="bodySmall" tone="muted" style={COLS.joined}>
          {shortDate(u.createdAt)}
        </Text>
        <Text variant="bodySmall" tone="muted" style={COLS.seen}>
          {relative(u.lastSeenAt, now)}
        </Text>
        <Text variant="bodySmall" style={[COLS.plants, styles.num]}>
          {full(u.plants)}
        </Text>
        <Text variant="bodySmall" style={[COLS.calls, styles.num]}>
          {full(u.aiCallsMonth)}
        </Text>
        <View style={COLS.tokens}>
          <UsageMeter tokens={u.tokensMonth} allowance={allowance} testID={`admin-usage-${u.id}`} />
        </View>
        <View style={COLS.ai}>
          <AiStatus on={u.aiEnabled} />
        </View>
        <View style={styles.chev}>
          <Icon name="chevron-right" size={16} color={colors.inkSubtle} />
        </View>
      </View>
    </RowShell>
  );
}

function CompactRow({ user: u, defaultTokens, now }: RowProps) {
  const allowance = allowanceFor(u, defaultTokens);
  return (
    <RowShell user={u} label={rowLabel(u, allowance, now)}>
      <View style={styles.compact}>
        <View style={styles.compactTop}>
          <Who user={u} />
          <AiStatus on={u.aiEnabled} />
        </View>
        <Text variant="caption" tone="muted" numberOfLines={1}>
          Joined {shortDate(u.createdAt)} · seen {relative(u.lastSeenAt, now).toLowerCase()} · {u.plants}{' '}
          {u.plants === 1 ? 'plant' : 'plants'} · {u.aiCallsMonth} calls
        </Text>
        <UsageMeter tokens={u.tokensMonth} allowance={allowance} testID={`admin-usage-${u.id}`} />
      </View>
    </RowShell>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  controls: { gap: spacing.md },
  controlsWide: { flexDirection: 'row', alignItems: 'center' },
  searchWide: { flex: 1, maxWidth: 420 },
  sortWide: { width: 340, marginLeft: 'auto' },
  empty: { paddingVertical: spacing.xl },
  header: { minHeight: 36 },
  rowTouch: { borderRadius: radii.sm },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 60,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xs,
  },
  who: { gap: 2, minWidth: 0, flexShrink: 1 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minWidth: 0 },
  name: { fontFamily: fontFamilies.sansMedium, flexShrink: 1 },
  num: { textAlign: 'right', fontVariant: ['tabular-nums'] },
  chev: { width: 16 },
  compact: { gap: spacing.sm, paddingVertical: spacing.md, paddingHorizontal: spacing.xxs },
  compactTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: spacing.md,
  },
});
