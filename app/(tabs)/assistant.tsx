import { useRef, useState } from 'react';
import { ScrollView, StyleSheet, View, type ScrollViewInstance } from 'react-native';

import { ChatReceiptRow, chatSuggestions } from '@/screens/ChatParts';
import { useTabLayout } from '@/screens/TabBar';
import { useChatStore, useData } from '@/state';
import { ChatBubble, Chip, EmptyState, IconButton, Screen, Text, TextField, spacing } from '@/ui';

function timeOf(iso: string): string {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function AssistantScreen() {
  const layout = useTabLayout();
  const data = useData();
  const messages = useChatStore((s) => s.messages);
  const sending = useChatStore((s) => s.sending);
  const source = useChatStore((s) => s.source);
  const [draft, setDraft] = useState('');
  const scroll = useRef<ScrollViewInstance>(null);

  const send = (text: string) => {
    const t = text.trim();
    if (!t || sending) return;
    setDraft('');
    void useChatStore.getState().send(t);
  };

  const status =
    source === 'ai'
      ? 'Answers by AI · actions can be undone'
      : source === 'mock'
        ? 'Offline helper · no AI key set'
        : 'Ask, or tell it what you did';

  const suggestions = chatSuggestions(data);

  const composer = (
    <View style={styles.composer}>
      <TextField
        label="Message"
        hideLabel
        placeholder="Ask, or tell me what you did…"
        value={draft}
        onChangeText={setDraft}
        onSubmitEditing={() => send(draft)}
        returnKeyType="send"
        submitBehavior="submit"
        containerStyle={styles.input}
        editable={!sending}
        testID="assistant-input"
      />
      <IconButton
        icon="arrow-right"
        accessibilityLabel="Send"
        variant="tonal"
        selected={!!draft.trim()}
        disabled={!draft.trim() || sending}
        onPress={() => send(draft)}
        testID="assistant-send"
      />
    </View>
  );

  return (
    <Screen
      edges={['top']}
      align={layout.align}
      gutter={layout.gutter}
      scroll={false}
      eyebrow="Assistant"
      title="Ask about your plants"
      titleSize="title"
      subtitle={status}
      right={
        messages.length ? (
          <IconButton
            icon="refresh"
            accessibilityLabel="Start a new conversation"
            onPress={() => useChatStore.getState().clear()}
            testID="assistant-clear"
          />
        ) : undefined
      }
      footer={composer}
      testID="assistant-screen"
    >
      <ScrollView
        ref={scroll}
        style={styles.flex}
        contentContainerStyle={styles.list}
        keyboardShouldPersistTaps="handled"
        onContentSizeChange={() => scroll.current?.scrollToEnd({ animated: true })}
      >
        {messages.length === 0 ? (
          <View style={styles.empty}>
            <EmptyState
              illustration="chat"
              title="“Watered the basil.” That’s all it takes."
              body="Log care in plain words, move a plant, or ask why a leaf looks wrong. Every change comes with a receipt you can undo."
            />
            <Text variant="overline" tone="muted" style={styles.try}>
              Try one
            </Text>
            <View style={styles.suggestions} role="list" accessibilityLabel="Suggestions">
              {suggestions.map((s, i) => (
                <Chip
                  key={s}
                  label={s}
                  onPress={() => send(s)}
                  accessibilityHint="Sends this message"
                  testID={`suggestion-${i}`}
                />
              ))}
            </View>
          </View>
        ) : (
          messages.map((m) => (
            <ChatBubble
              key={m.id}
              from={m.role}
              text={m.text}
              pending={m.pending && !m.text}
              timestamp={m.pending ? undefined : timeOf(m.at)}
              testID={`chat-${m.role}`}
            >
              {m.receipts.map((r) => (
                <ChatReceiptRow
                  key={r.logId}
                  receipt={r}
                  onUndo={() => void useChatStore.getState().undoReceipt(m.id, r.logId)}
                />
              ))}
              {m.error ? (
                <Text variant="bodySmall" tone="danger">
                  {m.error}
                </Text>
              ) : null}
            </ChatBubble>
          ))
        )}
      </ScrollView>
    </Screen>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  list: { paddingBottom: spacing.lg, flexGrow: 1 },
  empty: { gap: spacing.md },
  try: { marginTop: spacing.sm },
  suggestions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  composer: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingVertical: spacing.xs },
  input: { flex: 1 },
});
