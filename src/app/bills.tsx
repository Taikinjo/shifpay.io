
import { StyleSheet } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import ScreenHeader from '@/components/ScreenHeader';

export default function BillsScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <ScreenHeader
        title="Bills & Expenses"
        subtitle="Track your bills and payment dates"
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F7FA',
  },
});
