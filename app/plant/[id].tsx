import { useState } from 'react';
import { Platform, ScrollView, StyleSheet, View, useWindowDimensions } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';

import { localDate, relativeDay, type CareEvent, type Plant } from '@/core';
import { describePlacement } from '@/data/actions';
import { pickPlantPhoto, PhotoPermissionError } from '@/data/photos';
import { PlacementQuiz, type PlacementQuizResult } from '@/screens/PlacementQuiz';
import { CarePlan, History, Problems, Tips, WhySchedule } from '@/screens/PlantParts';
import { useQuickCare } from '@/screens/QuickCare';
import { capitalise, reasonFor } from '@/screens/format';
import { movePlantAndReplan, regenerateProfile, useAppStore, useDashboard, useData, usePlant } from '@/state';
import {
  Button,
  Card,
  Chip,
  Divider,
  EmptyState,
  Icon,
  IconButton,
  MoodBadge,
  PlantPhoto,
  Screen,
  SectionHeader,
  Sheet,
  Tag,
  Text,
  Touchable,
  radii,
  spacing,
  useReceipts,
  useTheme,
  type IconName,
} from '@/ui';

function goBack() {
  if (router.canGoBack()) router.back();
  else router.replace('/plants');
}

export default function PlantScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const view = usePlant(id);
  const data = useData();
  const dashboard = useDashboard();
  const care = useQuickCare();
  const receipts = useReceipts();
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const [editing, setEditing] = useState(false);
  const [moving, setMoving] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);

  const back = (
    <IconButton
      icon="chevron-left"
      accessibilityLabel="Back"
      onPress={goBack}
      variant="tonal"
      testID="plant-back"
    />
  );

  if (!view || !data || !dashboard) {
    return (
      <Screen top={back}>
        <EmptyState
          illustration="plants"
          title="We couldn’t find that plant."
          body="It may have been archived or removed."
          action={{ label: 'See all plants', onPress: () => router.replace('/plants') }}
        />
      </Screen>
    );
  }

  const { plant, zone, profile, events } = view;
  const settings = data.settings;
  const tz = settings.location?.timezone ?? 'UTC';
  const schedule = dashboard.schedules[plant.id];
  const mood = dashboard.moods[plant.id];
  const archived = plant.status === 'archived';
  const wide = width >= 760;

  const runPlantOp = async (label: string, next: Plant, icon: IconName) => {
    const res = await useAppStore.getState().run({
      action: 'other',
      label,
      before: null,
      after: null,
      patch: { upsertPlants: [next] },
    });
    receipts.push({ label: res.log.label, icon, onUndo: () => void useAppStore.getState().undo(res.log.id) });
    return res;
  };

  const addPhoto = async (source: 'camera' | 'library') => {
    setPhotoError(null);
    try {
      const photo = await pickPlantPhoto(source);
      if (!photo) return;
      const current = useAppStore.getState().data?.plants.find((p) => p.id === plant.id) ?? plant;
      await runPlantOp(
        `Added a photo of ${plant.nickname}`,
        { ...current, photoUris: [photo.uri, ...current.photoUris] },
        'camera',
      );
    } catch (e) {
      setPhotoError(
        e instanceof PhotoPermissionError
          ? 'Camera access is off. You can choose from your library instead.'
          : 'Couldn’t add that photo. Try another one.',
      );
    }
  };

  const archive = async () => {
    const res = await runPlantOp(`Archived ${plant.nickname}`, { ...plant, status: 'archived' }, 'trash');
    if (res) goBack();
  };

  const restore = async () => {
    await runPlantOp(`Restored ${plant.nickname}`, { ...plant, status: 'active' }, 'refresh');
  };

  const regenerate = async () => {
    setRegenerating(true);
    try {
      const res = await regenerateProfile(plant.id);
      if (res) {
        receipts.push({
          label: res.log.label,
          icon: 'refresh',
          onUndo: () => void useAppStore.getState().undo(res.log.id),
        });
      }
    } finally {
      setRegenerating(false);
    }
  };

  const logCare = async (type: CareEvent['type']) => {
    const res = await useAppStore.getState().logCare([plant.id], type);
    receipts.push({
      label: res.log.label,
      icon: 'check',
      onUndo: () => void useAppStore.getState().undo(res.log.id),
    });
  };

  const savePlacement = async (result: PlacementQuizResult) => {
    setMoving(true);
    try {
      const res = await movePlantAndReplan({
        plantId: plant.id,
        toZoneId: result.zoneId,
        toZoneName: result.newZoneName,
        placement: result.placement,
      });
      setEditing(false);
      if (res) {
        receipts.push({
          label: res.log.label,
          before: res.log.before,
          after: res.log.after,
          icon: 'location',
          onUndo: () => void useAppStore.getState().undo(res.log.id),
        });
      }
    } finally {
      setMoving(false);
    }
  };

  const nextDay = schedule
    ? relativeDay(localDate(new Date(schedule.nextWaterAt), tz), dashboard.today)
    : null;
  const dueNow = schedule ? schedule.dueInDays <= 0 && schedule.status !== 'postponed' : false;
  const generatedOn = profile ? localDate(new Date(profile.generatedAt), tz) : null;

  const hero = (
    <View style={[styles.heroWrap, wide && styles.heroWide]}>
      <PlantPhoto
        uri={plant.photoUris[0]}
        style={[styles.hero, wide && styles.heroImageWide]}
        accessibilityLabel={`Photo of ${plant.nickname}`}
      />
    </View>
  );

  const titleBlock = (
    <View style={[styles.titleBlock, wide && styles.titleWide]}>
      <Text variant="overline" tone="moss">
        {zone?.name ?? 'Unsorted'}
      </Text>
      <Text variant="display" testID="plant-name">
        {plant.nickname}
      </Text>
      <Text variant="subheading" tone="muted">
        {[
          plant.species.commonName !== plant.nickname ? plant.species.commonName : null,
          plant.species.scientificName,
        ]
          .filter(Boolean)
          .join(' · ') || 'Species unknown'}
      </Text>
      <View style={styles.tags}>
        {mood ? <MoodBadge mood={mood} /> : null}
        <Tag label={describePlacement(plant.placement)} icon="sun" />
        {plant.placement.pot ? (
          <Tag
            label={`${plant.placement.pot.size} ${plant.placement.pot.material.replace('_', ' ')} pot${plant.placement.pot.drainage ? '' : ', no hole'}`}
            icon="pot"
          />
        ) : null}
      </View>
      {profile?.summary ? (
        <Text variant="body" tone="muted" style={styles.summary}>
          {profile.summary}
        </Text>
      ) : null}
    </View>
  );

  return (
    <Screen top={back} testID="plant-screen">
      <View style={[styles.headerArea, wide && styles.headerRow]}>
        {hero}
        {titleBlock}
      </View>

      {archived ? (
        <Card variant="sunken" style={styles.section}>
          <Text variant="label">Archived</Text>
          <Text variant="bodySmall" tone="muted">
            No reminders for this one. Bring it back whenever you like.
          </Text>
          <Button label="Restore" icon="undo" variant="secondary" size="sm" onPress={() => void restore()} />
        </Card>
      ) : schedule ? (
        <Card
          variant={dueNow ? 'clay' : 'flat'}
          padding={spacing.lg + 2}
          style={styles.section}
          testID="next-due"
        >
          <Text variant="overline" tone={dueNow ? 'clay' : 'muted'}>
            {schedule.reminderType === 'check' ? 'Next soil check' : 'Next drink'}
          </Text>
          <Text variant="title">{capitalise(nextDay ?? '')}</Text>
          <Text variant="bodySmall" tone="muted">
            {reasonFor(plant.id, dashboard.briefInput.items, schedule)}
          </Text>
          <View style={styles.actions}>
            <Button
              label="Watered"
              icon="drop"
              size="sm"
              variant={schedule.reminderType === 'water' ? 'primary' : 'secondary'}
              haptic="success"
              onPress={() => void care.watered(plant.id)}
              accessibilityLabel={`Watered ${plant.nickname}`}
              testID={`watered-${plant.id}`}
            />
            <Button
              label="Check soil"
              icon="soil"
              size="sm"
              variant={schedule.reminderType === 'check' ? 'primary' : 'secondary'}
              onPress={() => care.checkSoil(plant.id)}
              accessibilityLabel={`Check soil for ${plant.nickname}`}
              testID={`check-${plant.id}`}
            />
            {dueNow ? (
              <Button
                label="Snooze"
                icon="snooze"
                size="sm"
                variant="ghost"
                onPress={() => void care.snooze(plant.id)}
                accessibilityLabel={`Snooze ${plant.nickname} until tomorrow`}
                testID={`snooze-${plant.id}`}
              />
            ) : null}
          </View>
        </Card>
      ) : null}

      {schedule && !archived ? (
        <View style={styles.section}>
          <SectionHeader title="Why this schedule" />
          <WhySchedule schedule={schedule} />
        </View>
      ) : null}

      {profile ? (
        <>
          <View style={styles.section}>
            <SectionHeader title="Care plan" />
            <CarePlan profile={profile} units={settings.units} />
          </View>
          {profile.placementTips.length ? (
            <View style={styles.section}>
              <SectionHeader title={`In its spot`} />
              <Tips tips={profile.placementTips} />
            </View>
          ) : null}
          {profile.commonProblems.length ? (
            <View style={styles.section}>
              <SectionHeader title="If something looks off" />
              <Problems problems={profile.commonProblems} />
            </View>
          ) : null}
        </>
      ) : (
        <Card variant="sunken" style={styles.section}>
          <Text variant="label">No care plan yet</Text>
          <Text variant="bodySmall" tone="muted">
            Generate one for this plant in its spot.
          </Text>
        </Card>
      )}

      <View style={styles.section}>
        <SectionHeader title="Photos" meta={String(plant.photoUris.length)} />
        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.photos}>
          <Touchable
            role="button"
            accessibilityLabel={Platform.OS === 'web' ? 'Add a photo' : 'Add a photo from your library'}
            onPress={() => void addPhoto('library')}
            style={({ pressed }) => [
              styles.addPhoto,
              { borderColor: colors.border, backgroundColor: pressed ? colors.paperSunken : 'transparent' },
            ]}
            testID="add-photo"
          >
            <Icon name="image" size={22} color={colors.inkMuted} />
            <Text variant="caption" tone="muted">
              Add photo
            </Text>
          </Touchable>
          {Platform.OS !== 'web' ? (
            <Touchable
              role="button"
              accessibilityLabel="Take a photo"
              onPress={() => void addPhoto('camera')}
              style={({ pressed }) => [
                styles.addPhoto,
                { borderColor: colors.border, backgroundColor: pressed ? colors.paperSunken : 'transparent' },
              ]}
            >
              <Icon name="camera" size={22} color={colors.inkMuted} />
              <Text variant="caption" tone="muted">
                Camera
              </Text>
            </Touchable>
          ) : null}
          {plant.photoUris.map((uri, i) => (
            <PlantPhoto
              key={`${uri.slice(0, 64)}-${i}`}
              uri={uri}
              style={styles.photo}
              accessibilityLabel={`Photo ${i + 1} of ${plant.nickname}`}
            />
          ))}
        </ScrollView>
        {photoError ? (
          <Text variant="caption" tone="danger">
            {photoError}
          </Text>
        ) : null}
      </View>

      <View style={styles.section}>
        <SectionHeader title="History" meta={events.length ? String(events.length) : undefined} />
        <History events={events} today={dashboard.today} timezone={tz} />
      </View>

      {!archived ? (
        <View style={styles.section}>
          <SectionHeader title="Log care" />
          <View style={styles.chips}>
            <Chip
              label="Fed"
              icon="leaf"
              onPress={() => void logCare('fertilized')}
              testID="log-fertilized"
            />
            <Chip
              label="Rotated"
              icon="refresh"
              onPress={() => void logCare('rotated')}
              testID="log-rotated"
            />
            <Chip
              label="Repotted"
              icon="pot"
              onPress={() => void logCare('repotted')}
              testID="log-repotted"
            />
          </View>
        </View>
      ) : null}

      <View style={styles.section}>
        <SectionHeader title="Manage" />
        <View>
          <ManageRow
            icon="location"
            label="Edit placement"
            detail="Move it, or update its light and pot"
            onPress={() => setEditing(true)}
            testID="edit-placement"
          />
          <Divider />
          <ManageRow
            icon="refresh"
            label={regenerating ? 'Writing a new plan…' : 'Regenerate plan'}
            detail="Ask for a fresh care plan for this spot"
            onPress={() => void regenerate()}
            disabled={regenerating}
            testID="regenerate-plan"
          />
          {!archived ? (
            <>
              <Divider />
              <ManageRow
                icon="trash"
                label="Archive"
                detail="Stops reminders. You can undo."
                onPress={() => void archive()}
                destructive
                testID="archive-plant"
              />
            </>
          ) : null}
        </View>
      </View>

      {profile ? (
        <Text variant="caption" tone="subtle" style={styles.meta} testID="plan-meta">
          {`Plan v${profile.version} · ${profile.model}${generatedOn ? ` · ${generatedOn}` : ''}`}
        </Text>
      ) : null}

      {care.sheet}
      <Sheet
        visible={editing}
        onClose={() => setEditing(false)}
        title="Edit placement"
        subtitle="We’ll rewrite the care plan for the new spot."
        maxHeightRatio={0.94}
      >
        <ScrollView
          style={styles.sheetScroll}
          contentContainerStyle={styles.sheetContent}
          keyboardShouldPersistTaps="handled"
        >
          {editing ? (
            <PlacementQuiz
              zones={data.zones}
              initial={plant.placement}
              initialZoneId={plant.zoneId}
              plantName={plant.nickname}
              submitLabel="Save & replan"
              busy={moving}
              onSubmit={(r) => void savePlacement(r)}
              onCancel={() => setEditing(false)}
            />
          ) : null}
        </ScrollView>
      </Sheet>
    </Screen>
  );
}

function ManageRow({
  icon,
  label,
  detail,
  onPress,
  destructive,
  disabled,
  testID,
}: {
  icon: 'location' | 'refresh' | 'trash';
  label: string;
  detail: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
  testID?: string;
}) {
  const { colors } = useTheme();
  return (
    <Touchable
      role="button"
      accessibilityLabel={`${label}. ${detail}`}
      accessibilityState={{ disabled, busy: disabled }}
      aria-disabled={disabled || undefined}
      aria-busy={disabled || undefined}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [styles.manage, pressed && { backgroundColor: colors.paperSunken }]}
      testID={testID}
    >
      <Icon name={icon} size={20} color={destructive ? colors.danger : colors.inkMuted} />
      <View style={styles.flex}>
        <Text variant="body" tone={destructive ? 'danger' : 'ink'}>
          {label}
        </Text>
        <Text variant="caption" tone="muted">
          {detail}
        </Text>
      </View>
      <Icon name="chevron-right" size={18} color={colors.inkSubtle} />
    </Touchable>
  );
}

const styles = StyleSheet.create({
  headerArea: { gap: spacing.xl, marginBottom: spacing.xxl },
  headerRow: { flexDirection: 'row', alignItems: 'flex-end' },
  heroWrap: {},
  heroWide: { flex: 5, marginRight: 0 },
  hero: { width: '100%', aspectRatio: 4 / 5, maxHeight: 460, borderRadius: radii.xl },
  heroImageWide: { aspectRatio: 3 / 4 },
  titleBlock: { gap: spacing.sm },
  titleWide: { flex: 6, paddingBottom: spacing.lg },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs + 2, marginTop: spacing.xs },
  summary: { marginTop: spacing.sm, maxWidth: 520 },
  section: { gap: spacing.md, marginBottom: spacing.xxl },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.sm },
  photos: { gap: spacing.sm, paddingRight: spacing.lg },
  addPhoto: {
    width: 88,
    height: 110,
    borderRadius: radii.md,
    borderWidth: 1,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: spacing.xs,
  },
  photo: { width: 88, height: 110, borderRadius: radii.md },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  manage: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 60,
    paddingVertical: spacing.sm,
    borderRadius: radii.sm,
  },
  meta: { marginTop: -spacing.lg },
  sheetScroll: { flexGrow: 0 },
  sheetContent: { paddingBottom: spacing.xl },
  flex: { flex: 1, gap: 2 },
});
