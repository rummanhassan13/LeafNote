import { Tabs } from 'expo-router/js-tabs';

import { useData } from '@/state';
import { LeafTabBar } from '@/screens/TabBar';
import { useTheme } from '@/ui';

export default function TabsLayout() {
  const { colors } = useTheme();
  const data = useData();
  const unread = data?.inbox.filter((i) => !i.readAt).length ?? 0;
  return (
    <Tabs
      tabBar={(props) => <LeafTabBar {...props} badges={{ index: unread }} />}
      screenOptions={{ headerShown: false, sceneStyle: { backgroundColor: colors.paper } }}
    >
      <Tabs.Screen name="index" options={{ title: 'Today' }} />
      <Tabs.Screen name="plants" options={{ title: 'Plants' }} />
      <Tabs.Screen name="assistant" options={{ title: 'Assistant' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
