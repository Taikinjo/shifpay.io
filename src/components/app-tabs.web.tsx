
import {
  Tabs,
  TabList,
  TabTrigger,
  TabSlot,
} from 'expo-router/ui';

import {
  StyleSheet,
  Text,
} from 'react-native';

export default function AppTabs() {
  return (
    <Tabs>
      <TabSlot style={styles.content} />

      <TabList style={styles.tabBar}>
        <TabTrigger
          name="calendar"
          href="/"
          style={styles.tab}
        >
          <Text style={styles.tabText}>Calendar</Text>
        </TabTrigger>

        <TabTrigger
          name="work"
          href="/work"
          style={styles.tab}
        >
          <Text style={styles.tabText}>Work</Text>
        </TabTrigger>

        <TabTrigger
          name="income"
          href="/income"
          style={styles.tab}
        >
          <Text style={styles.tabText}>Income</Text>
        </TabTrigger>

        <TabTrigger
          name="bills"
          href="/bills"
          style={styles.tab}
        >
          <Text style={styles.tabText}>Bills</Text>
        </TabTrigger>
      </TabList>
    </Tabs>
  );
}

const styles = StyleSheet.create({
  content: {
    flex: 1,
  },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    paddingVertical: 12,
  },
  tab: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
  },
  tabText: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1F2937',
  },
});
