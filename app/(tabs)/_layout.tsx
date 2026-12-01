import { useWindowDimensions } from 'react-native';
import { Tabs } from 'expo-router/js-tabs';

import { useData } from '@/state';
import { LeafTabBar, RAIL_BREAKPOINT } from '@/screens/TabBar';
import { useTheme } from '@/ui';

export default function TabsLayout() {
  const { colors } = useTheme();
  const data = useData();
  const { width } = useWindowDimensions();
  const rail = width >= RAIL_BREAKPOINT;
  const unread = data?.inbox.filter((i) => !i.readAt).length ?? 0;
  return (
    <Tabs
      tabBar={(props) => <LeafTabBar {...props} rail={rail} badges={{ index: unread }} />}
      screenOptions={{
        headerShown: false,
        sceneStyle: { backgroundColor: colors.paper },
        tabBarPosition: rail ? 'left' : 'bottom',
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Today' }} />
      <Tabs.Screen name="plants" options={{ title: 'Plants' }} />
      <Tabs.Screen name="assistant" options={{ title: 'Assistant' }} />
      <Tabs.Screen name="settings" options={{ title: 'Settings' }} />
    </Tabs>
  );
}
