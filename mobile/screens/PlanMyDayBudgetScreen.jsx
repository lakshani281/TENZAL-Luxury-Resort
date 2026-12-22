import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Image,
  TouchableOpacity,
  SafeAreaView,
  ScrollView,
  StatusBar,
  Platform,
} from 'react-native';
import Slider from '@react-native-community/slider';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SERIF_FONT, formatLkr } from '../theme/tokens';

export default function PlanMyDayBudgetScreen({
  navigation,
  initialBudget = 25000,
  onNext,
  onBack,
}) {
  const [budget, setBudget] = useState(Number(initialBudget) || 25000);

  const handleNext = () => {
    if (onNext) onNext(budget);
    else if (navigation?.navigate) navigation.navigate('Interests');
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />
      <ScrollView contentContainerStyle={styles.scrollContainer} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <TouchableOpacity
            style={styles.backButton}
            onPress={onBack || (() => navigation?.goBack())}
            activeOpacity={0.7}
          >
            <Ionicons name="arrow-back" size={20} color={COLORS.primaryDark} />
          </TouchableOpacity>
          <View style={styles.headerTextContainer}>
            <Text style={styles.title}>Your day, your way</Text>
            <Text style={styles.subtitle}>Personalise your escape · 2 of 5</Text>
          </View>
        </View>

        <View style={styles.progressBarBackground}>
          <View style={styles.progressBarFill} />
        </View>

        <View style={styles.imageContainer}>
          <Image
            source={{
              uri: 'https://images.unsplash.com/photo-1540541338287-41700207dee6?q=80&w=1000&auto=format&fit=crop',
            }}
            style={styles.bannerImage}
            resizeMode="cover"
          />
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.badgeText}>YOUR BUDGET</Text>
          <Text style={styles.questionText}>What is your day budget?</Text>
          <Text style={styles.descriptionText}>Includes excursions, transport, and dining estimates in LKR.</Text>
        </View>

        <View style={styles.budgetCard}>
          <Text style={styles.budgetLabel}>Target daily spend</Text>
          <Text style={styles.amountDisplay}>{formatLkr(budget)}</Text>

          <Slider
            style={styles.slider}
            minimumValue={5000}
            maximumValue={100000}
            step={1000}
            value={budget}
            onValueChange={(val) => setBudget(Math.round(val))}
            minimumTrackTintColor={COLORS.primary}
            maximumTrackTintColor="#DCE2E5"
            thumbTintColor={COLORS.primary}
          />
          <View style={styles.rangeLabels}>
            <Text style={styles.rangeText}>LKR 5,000</Text>
            <Text style={styles.rangeText}>LKR 100,000</Text>
          </View>
        </View>

        <TouchableOpacity style={styles.continueButton} onPress={handleNext} activeOpacity={0.85}>
          <Text style={styles.continueButtonText}>Continue</Text>
          <Ionicons name="arrow-forward" size={18} color={COLORS.white} style={styles.arrowIcon} />
        </TouchableOpacity>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  scrollContainer: {
    paddingHorizontal: 22,
    paddingTop: 16,
    paddingBottom: 40,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 18,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 14,
  },
  headerTextContainer: {
    flex: 1,
  },
  title: {
    fontSize: 22,
    fontFamily: SERIF_FONT,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  progressBarBackground: {
    height: 4,
    backgroundColor: COLORS.border,
    borderRadius: 2,
    marginBottom: 20,
    overflow: 'hidden',
  },
  progressBarFill: {
    width: '40%',
    height: '100%',
    backgroundColor: COLORS.primary,
    borderRadius: 2,
  },
  imageContainer: {
    height: 175,
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 22,
  },
  bannerImage: {
    width: '100%',
    height: '100%',
  },
  sectionHeader: {
    marginBottom: 20,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
    letterSpacing: 1.2,
    marginBottom: 6,
  },
  questionText: {
    fontSize: 24,
    fontFamily: SERIF_FONT,
    fontWeight: '700',
    color: COLORS.primaryDark,
    marginBottom: 4,
  },
  descriptionText: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  budgetCard: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: COLORS.border,
    padding: 20,
    marginBottom: 28,
  },
  budgetLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
    marginBottom: 6,
  },
  amountDisplay: {
    fontFamily: SERIF_FONT,
    fontSize: 26,
    fontWeight: '700',
    color: COLORS.primaryDark,
    marginBottom: 14,
  },
  slider: {
    width: '100%',
    height: 40,
  },
  rangeLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  rangeText: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: '600',
  },
  continueButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 15,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  continueButtonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '600',
  },
  arrowIcon: {
    marginLeft: 8,
  },
});
