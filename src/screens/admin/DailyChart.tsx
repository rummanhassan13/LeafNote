/**
 * Daily activity for the last N days, as small multiples of single-series column charts that share one
 * x-axis (sign-ups and AI calls differ by two orders of magnitude, so they never share a y-axis). Tokens
 * are a second view. Hover, press or keyboard focus on a day shows every panel's value in the readout;
 * a text summary and a table view carry the same numbers without pointing at anything.
 */
import { useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import Svg, { G, Line, Path, Rect, Text as SvgText } from 'react-native-svg';

import type { AdminDay } from '@/backend/contract';
import { Button, Divider, SegmentedControl, Text, Touchable, fontFamilies, spacing, useTheme } from '@/ui';
import { svgA11y } from '@/ui/svgA11y';

import { compact, dayLabel, dayShort, full, niceTicks } from './format';

export type ChartView = 'activity' | 'tokens';
type Metric = 'signups' | 'aiCalls' | 'tokens';

const METRICS: Record<Metric, { title: string; unit: (n: number) => string; height: number }> = {
  signups: { title: 'Sign-ups', unit: (n) => (n === 1 ? 'sign-up' : 'sign-ups'), height: 96 },
  aiCalls: { title: 'AI calls', unit: (n) => (n === 1 ? 'AI call' : 'AI calls'), height: 150 },
  tokens: { title: 'Tokens', unit: () => 'tokens', height: 262 },
};

const PANELS: Record<ChartView, Metric[]> = { activity: ['signups', 'aiCalls'], tokens: ['tokens'] };

const AXIS_W = 40;
const TOP_PAD = 18; // room for the peak label
const X_AXIS_H = 22;
const BOTTOM_PAD = 6; // keeps the 0 tick label inside panels without an x-axis
const PANEL_GAP = 20;
const TITLE_H = 22;

function columnPath(x: number, y: number, w: number, base: number): string {
  const h = base - y;
  const r = Math.min(4, w / 2, h);
  return `M${x},${base}L${x},${y + r}Q${x},${y} ${x + r},${y}L${x + w - r},${y}Q${x + w},${y} ${x + w},${y + r}L${x + w},${base}Z`;
}

function describeDay(d: AdminDay, metrics: Metric[]): string {
  return metrics.map((m) => `${full(d[m])} ${METRICS[m].unit(d[m])}`).join(', ');
}

function peakOf(days: AdminDay[], m: Metric): number {
  let best = 0;
  days.forEach((d, i) => {
    if (d[m] > days[best][m]) best = i;
  });
  return best;
}

/** One-paragraph text equivalent of the chart. */
export function chartSummary(days: AdminDay[], view: ChartView): string {
  if (days.length === 0) return 'No activity recorded yet.';
  const parts = PANELS[view].map((m) => {
    const total = days.reduce((s, d) => s + d[m], 0);
    const p = days[peakOf(days, m)];
    return `${full(total)} ${METRICS[m].unit(total)}, busiest ${dayLabel(p.day)} with ${full(p[m])}`;
  });
  return `Last ${days.length} days: ${parts.join('; ')}.`;
}

interface PanelProps {
  days: AdminDay[];
  metric: Metric;
  width: number;
  active: number | null;
  showXAxis: boolean;
}

function Panel({ days, metric, width, active, showXAxis }: PanelProps) {
  const { colors } = useTheme();
  const spec = METRICS[metric];
  const plotW = Math.max(0, width - AXIS_W);
  const n = days.length;
  const slot = n > 0 ? plotW / n : 0;
  const barW = Math.min(24, Math.max(2, slot * 0.62));
  const max = Math.max(0, ...days.map((d) => d[metric]));
  const ticks = niceTicks(max, metric === 'signups' ? 2 : 3);
  const top = ticks[ticks.length - 1] || 1;
  const plotH = spec.height;
  const base = TOP_PAD + plotH;
  const svgH = base + (showXAxis ? X_AXIS_H : BOTTOM_PAD);
  const y = (v: number) => base - (v / top) * plotH;
  const peak = peakOf(days, metric);
  const labelEvery = slot * 7 >= 56 ? 7 : 14;
  const total = days.reduce((s, d) => s + d[metric], 0);
  const tickFont = { fontFamily: fontFamilies.sans, fontSize: 11 };

  return (
    <View style={styles.panel} testID={`admin-chart-${metric}`}>
      <View style={[styles.panelTitle, { paddingLeft: AXIS_W }]}>
        <Text variant="label">{spec.title}</Text>
        <Text variant="caption" tone="subtle">
          {compact(total)} in {n} days
        </Text>
      </View>
      {width > 0 ? (
        <Svg width={width} height={svgH} {...svgA11y()}>
          {ticks.map((t) => (
            <G key={t}>
              <Line
                x1={AXIS_W}
                x2={width}
                y1={y(t)}
                y2={y(t)}
                stroke={t === 0 ? colors.border : colors.hairline}
                strokeWidth={1}
              />
              <SvgText x={AXIS_W - 8} y={y(t) + 4} textAnchor="end" fill={colors.inkSubtle} {...tickFont}>
                {compact(t)}
              </SvgText>
            </G>
          ))}
          {active != null ? (
            <Rect
              x={AXIS_W + active * slot}
              y={TOP_PAD - 6}
              width={slot}
              height={plotH + 6}
              fill={colors.paperSunken}
              opacity={0.9}
            />
          ) : null}
          {days.map((d, i) => {
            const v = d[metric];
            if (v <= 0) return null;
            const x = AXIS_W + i * slot + (slot - barW) / 2;
            const dim = active != null && active !== i;
            return (
              <Path
                key={d.day}
                d={columnPath(x, y(v), barW, base)}
                fill={active === i ? colors.mossInk : colors.moss}
                opacity={dim ? 0.55 : 1}
              />
            );
          })}
          {days[peak] && days[peak][metric] > 0 ? (
            <SvgText
              x={AXIS_W + peak * slot + slot / 2}
              y={y(days[peak][metric]) - 6}
              textAnchor="middle"
              fill={colors.inkMuted}
              {...tickFont}
              fontFamily={fontFamilies.sansMedium}
            >
              {compact(days[peak][metric])}
            </SvgText>
          ) : null}
          {showXAxis
            ? days.map((d, i) =>
                (n - 1 - i) % labelEvery === 0 ? (
                  <SvgText
                    key={d.day}
                    x={AXIS_W + i * slot + slot / 2}
                    y={base + 16}
                    textAnchor={i === n - 1 ? 'end' : i === 0 ? 'start' : 'middle'}
                    fill={colors.inkSubtle}
                    {...tickFont}
                  >
                    {dayShort(d.day)}
                  </SvgText>
                ) : null,
              )
            : null}
        </Svg>
      ) : (
        <View style={{ height: svgH }} />
      )}
    </View>
  );
}

export interface DailyChartProps {
  days: AdminDay[];
  testID?: string;
}

export function DailyChart({ days, testID = 'admin-chart' }: DailyChartProps) {
  const { colors } = useTheme();
  const [view, setView] = useState<ChartView>('activity');
  const [width, setWidth] = useState(0);
  const [active, setActive] = useState<number | null>(null);
  const [table, setTable] = useState(false);
  const metrics = PANELS[view];
  const n = days.length;
  const slot = n > 0 ? Math.max(0, width - AXIS_W) / n : 0;
  const activeDay = active != null ? days[active] : null;
  const summary = chartSummary(days, view);

  // Height of the panels block (titles + plots + shared x-axis), for the hit layer.
  const blockH = metrics.reduce(
    (h, m, i) =>
      h +
      TITLE_H +
      TOP_PAD +
      METRICS[m].height +
      (i > 0 ? PANEL_GAP : 0) +
      (i < metrics.length - 1 ? BOTTOM_PAD : 0),
    X_AXIS_H,
  );

  return (
    <View style={styles.wrap} testID={testID}>
      <View style={styles.controls}>
        <SegmentedControl
          accessibilityLabel="Chart"
          options={[
            { value: 'activity', label: 'Sign-ups & AI calls' },
            { value: 'tokens', label: 'Tokens' },
          ]}
          value={view}
          onChange={(v) => {
            setView(v);
            setActive(null);
          }}
          style={styles.segment}
          testID="admin-chart-view"
        />
      </View>

      <View
        style={[styles.readout, { borderColor: colors.hairline }]}
        accessibilityLiveRegion="polite"
        aria-live="polite"
        testID="admin-chart-readout"
      >
        {activeDay ? (
          <Text variant="bodySmall">
            <Text variant="bodySmall" style={styles.strong}>
              {dayLabel(activeDay.day)}
            </Text>
            {'   '}
            {metrics.map((m, i) => (
              <Text key={m} variant="bodySmall" tone="muted">
                {i > 0 ? '  ·  ' : ''}
                <Text variant="bodySmall" style={styles.strong}>
                  {full(activeDay[m])}
                </Text>{' '}
                {METRICS[m].unit(activeDay[m])}
              </Text>
            ))}
            <Text variant="bodySmall" tone="subtle">
              {'  ·  '}
              {full(activeDay.activeUsers)} active
            </Text>
          </Text>
        ) : (
          <Text variant="bodySmall" tone="muted">
            {summary}
          </Text>
        )}
      </View>

      <View
        onLayout={(e: LayoutChangeEvent) => setWidth(Math.floor(e.nativeEvent.layout.width))}
        style={styles.block}
        accessibilityLabel={summary}
        testID="admin-chart-plot"
      >
        {metrics.map((m, i) => (
          <View key={m} style={i > 0 ? { marginTop: PANEL_GAP } : null}>
            <Panel
              days={days}
              metric={m}
              width={width}
              active={active}
              showXAxis={i === metrics.length - 1}
            />
          </View>
        ))}
        {width > 0 ? (
          <View
            style={[styles.hitLayer, { left: AXIS_W, height: blockH }]}
            onPointerLeave={() => setActive(null)}
          >
            {days.map((d, i) => (
              <Touchable
                key={d.day}
                role="button"
                accessibilityLabel={`${dayLabel(d.day)}: ${describeDay(d, metrics)}`}
                onHoverIn={() => setActive(i)}
                onHoverOut={() => setActive((a) => (a === i ? null : a))}
                onPressIn={() => setActive(i)}
                onPress={() => setActive(i)}
                onFocus={() => setActive(i)}
                onBlur={() => setActive((a) => (a === i ? null : a))}
                hitSlop={0}
                focusRadius={2}
                style={[styles.hit, { width: slot }]}
                testID={`admin-chart-day-${d.day}`}
              />
            ))}
          </View>
        ) : null}
      </View>

      <View style={styles.tableToggle}>
        <Button
          label={table ? 'Hide table' : 'Show as table'}
          variant="ghost"
          size="sm"
          icon={table ? 'chevron-down' : 'grid'}
          onPress={() => setTable((t) => !t)}
          testID="admin-chart-table-toggle"
        />
      </View>
      {table ? <DailyTable days={days} /> : null}
    </View>
  );
}

function DailyTable({ days }: { days: AdminDay[] }) {
  const cols: { key: keyof AdminDay; label: string }[] = [
    { key: 'signups', label: 'Sign-ups' },
    { key: 'aiCalls', label: 'AI calls' },
    { key: 'tokens', label: 'Tokens' },
    { key: 'activeUsers', label: 'Active' },
  ];
  return (
    <View role="table" accessibilityLabel="Daily activity" testID="admin-chart-table">
      <View role="row" style={styles.tRow}>
        <Text variant="caption" tone="muted" style={styles.tDay} role="columnheader">
          Day
        </Text>
        {cols.map((c) => (
          <Text key={c.key} variant="caption" tone="muted" style={styles.tNum} role="columnheader">
            {c.label}
          </Text>
        ))}
      </View>
      <Divider />
      {[...days].reverse().map((d) => (
        <View key={d.day} role="row" style={styles.tRow}>
          <Text variant="bodySmall" style={styles.tDay} role="cell">
            {dayLabel(d.day)}
          </Text>
          {cols.map((c) => (
            <Text key={c.key} variant="bodySmall" style={styles.tNum} role="cell">
              {compact(d[c.key] as number)}
            </Text>
          ))}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: spacing.md },
  controls: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: spacing.md },
  segment: { width: 320, maxWidth: '100%' },
  readout: {
    minHeight: 40,
    justifyContent: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    paddingBottom: spacing.sm,
  },
  strong: { fontFamily: fontFamilies.sansMedium },
  block: { position: 'relative' },
  panel: { gap: 0 },
  panelTitle: {
    height: TITLE_H,
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: spacing.sm,
  },
  hitLayer: { position: 'absolute', top: 0, right: 0, flexDirection: 'row' },
  hit: { height: '100%' },
  tableToggle: { flexDirection: 'row' },
  tRow: { flexDirection: 'row', alignItems: 'center', minHeight: 32, gap: spacing.sm },
  tDay: { flex: 1.4 },
  tNum: { flex: 1, textAlign: 'right', fontVariant: ['tabular-nums'] },
});
