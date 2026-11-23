
import {
  Tabs,
  TabList,
  TabTrigger,
  TabSlot,
} from 'expo-router/ui';

import {
  StyleSheet,
  Text,
  View,
} from 'react-native';

export function AppTabs() {
  return (
    <Tabs>
      <View style={styles.container}>
        {/* Main screen area */}
        <View style={styles.screen}>
          <TabSlot />
        </View>

        {/* Bottom navigation */}
        <TabList style={styles.tabBar}>
          {/* Calendar */}
          <TabTrigger
            name="index"
            href="/"
            style={styles.tab}
          >
            <Text style={styles.tabText}>
              Calendar
            </Text>
          </TabTrigger>

          {/* Overview */}
          <TabTrigger
            name="work"
            href="/work"
            style={styles.tab}
          >
            <Text style={styles.tabText}>
              Overview
            </Text>
          </TabTrigger>

          {/* Finances */}
          <TabTrigger
            name="income"
            href="/income"
            style={styles.tab}
          >
            <Text style={styles.tabText}>
              Finances
            </Text>
          </TabTrigger>

          {/* Settings */}
          <TabTrigger
            name="bills"
            href="/bills"
            style={styles.tab}
          >
            <Text style={styles.tabText}>
              Settings
            </Text>
          </TabTrigger>
        </TabList>
      </View>
    </Tabs>
  );
}

export default AppTabs;

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F7FA',
  },

  screen: {
    flex: 1,
  },

  tabBar: {
    flexDirection: 'row',
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E5E7EB',
    paddingVertical: 10,
  },

  tab: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingVertical: 10,
    paddingHorizontal: 2,
  },

  tabText: {
    fontSize: 13,
    color: '#374151',
    fontWeight: '600',
  },
});
