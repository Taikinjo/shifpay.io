import { NativeTabs } from 'expo-router/native-tabs';

import { useAppPreferences } from '@/storage/app-preferences';

export function AppTabs() {
  const { language } = useAppPreferences();
  const japanese = language === 'ja';

  return (
    <NativeTabs>
      <NativeTabs.Trigger name="index">
        <NativeTabs.Trigger.Label>
          {japanese ? 'カレンダー' : 'Calendar'}
        </NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf="calendar"
          md="calendar_month"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="work">
        <NativeTabs.Trigger.Label>
          {japanese ? '概要' : 'Overview'}
        </NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf="clock"
          md="schedule"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="income">
        <NativeTabs.Trigger.Label>
          {japanese ? '家計' : 'Finances'}
        </NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf="wallet.pass"
          md="account_balance_wallet"
        />
      </NativeTabs.Trigger>

      <NativeTabs.Trigger name="bills">
        <NativeTabs.Trigger.Label>
          {japanese ? '設定' : 'Settings'}
        </NativeTabs.Trigger.Label>
        <NativeTabs.Trigger.Icon
          sf="gearshape"
          md="settings"
        />
      </NativeTabs.Trigger>
    </NativeTabs>
  );
}

export default AppTabs;
