
import { NativeTabs } from 'expo-router/native-tabs';

export function AppTabs() {
  return (
    <NativeTabs>
      {/* Calendar */}
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>
          Calendar
        </NativeTabs.Trigger.Label>

        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/home.png')}
        />
      </NativeTabs.Trigger>

      {/* Overview */}
      <NativeTabs.Trigger name="work">
        <NativeTabs.Trigger.Label>
          Overview
        </NativeTabs.Trigger.Label>

        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/explore.png')}
        />
      </NativeTabs.Trigger>

      {/* Finances */}
      <NativeTabs.Trigger name="income">
        <NativeTabs.Trigger.Label>
          Finances
        </NativeTabs.Trigger.Label>

        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/home.png')}
        />
      </NativeTabs.Trigger>

      {/* Settings */}
      <NativeTabs.Trigger name="bills">
        <NativeTabs.Trigger.Label>
          Settings
        </NativeTabs.Trigger.Label>

        <NativeTabs.Trigger.Icon
          src={require('@/assets/images/tabIcons/explore.png')}
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

export default AppTabs;
