
import {
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';

import { SafeAreaView } from 'react-native-safe-area-context';

export default function FinancesScreen() {
  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        contentContainerStyle={styles.content}
      >
        {/* Page Header */}
        <View style={styles.header}>
          <Text style={styles.title}>
            Finances
          </Text>

          <Text style={styles.subtitle}>
            Paydays, Bills & Expenses
          </Text>
        </View>

        {/* Financial Overview Card */}
        <View style={styles.card}>
          <Text style={styles.cardTitle}>
            Your Financial Overview
          </Text>

          <Text style={styles.cardDescription}>
            Manage your income, bills, and
            expenses in one place.
          </Text>

          <Text style={styles.cardDescription}>
            Financial events from your calendar
            will appear here automatically.
          </Text>
        </View>

        {/* Upcoming Features */}
        <View style={styles.section}>
          <Text style={styles.sectionTitle}>
            Coming Next
          </Text>

          <View style={styles.featureCard}>
            <View style={styles.featureRow}>
              <View style={styles.iconBox}>
                <Text style={styles.iconText}>
                  $
                </Text>
              </View>

              <View style={styles.featureInfo}>
                <Text style={styles.featureTitle}>
                  Income & Expenses
                </Text>

                <Text style={styles.featureDescription}>
                  See paydays and bills organized
                  by date.
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.featureCard}>
            <View style={styles.featureRow}>
              <View style={styles.iconBox}>
                <Text style={styles.iconText}>
                  ✎
                </Text>
              </View>

              <View style={styles.featureInfo}>
                <Text style={styles.featureTitle}>
                  Edit Financial Events
                </Text>

                <Text style={styles.featureDescription}>
                  Change an event's name, amount,
                  currency, and recurrence.
                </Text>
              </View>
            </View>
          </View>

          <View style={styles.featureCard}>
            <View style={styles.featureRow}>
              <View style={styles.iconBox}>
                <Text style={styles.iconText}>
                  ↻
                </Text>
              </View>

              <View style={styles.featureInfo}>
                <Text style={styles.featureTitle}>
                  Recurring Payments
                </Text>

                <Text style={styles.featureDescription}>
                  View recurring income and bills
                  alongside one-time payments.
                </Text>
              </View>
            </View>
          </View>
        </View>

        {/* Help Text */}
        <Text style={styles.footerText}>
          For now, continue adding Income and
          Bills through the Calendar tab.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#F5F7FA',
  },

  content: {
    padding: 20,
    paddingBottom: 40,
  },

  header: {
    marginBottom: 25,
  },

  title: {
    fontSize: 28,
    fontWeight: 'bold',
    color: '#1F2937',
  },

  subtitle: {
    fontSize: 14,
    color: '#6B7280',
    marginTop: 5,
  },

  card: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 20,
    gap: 12,
  },

  cardTitle: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1F2937',
  },

  cardDescription: {
    fontSize: 14,
    lineHeight: 22,
    color: '#6B7280',
  },

  section: {
    marginTop: 28,
  },

  sectionTitle: {
    fontSize: 17,
    fontWeight: 'bold',
    color: '#1F2937',
    marginBottom: 12,
  },

  featureCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    padding: 15,
    marginBottom: 10,
  },

  featureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },

  iconBox: {
    width: 42,
    height: 42,
    borderRadius: 10,
    backgroundColor: '#EFF6FF',
    justifyContent: 'center',
    alignItems: 'center',
  },

  iconText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#2563EB',
  },

  featureInfo: {
    flex: 1,
  },

  featureTitle: {
    fontSize: 15,
    fontWeight: '600',
    color: '#1F2937',
  },

  featureDescription: {
    fontSize: 13,
    lineHeight: 19,
    color: '#6B7280',
    marginTop: 5,
  },

  footerText: {
    fontSize: 12,
    color: '#9CA3AF',
    lineHeight: 18,
    textAlign: 'center',
    marginTop: 25,
  },
});
