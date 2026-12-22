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
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SERIF_FONT } from '../theme/tokens';

export default function PlanMyDayTravellersScreen({
  navigation,
  initialTravellers = 2,
  onNext,
  onBack,
}) {
  const [peopleCount, setPeopleCount] = useState(Math.max(1, Number(initialTravellers) || 2));

  const increment = () => setPeopleCount((prev) => Math.min(20, prev + 1));
  const decrement = () => setPeopleCount((prev) => Math.max(1, prev - 1));

  const handleBack = () => {
    if (onBack) onBack();
    else if (navigation?.goBack) navigation.goBack();
  };

  const handleNext = () => {
    if (onNext) onNext(peopleCount);
    else if (navigation?.navigate) navigation.navigate('Summary');
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />
      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={styles.header}>
          <TouchableOpacity style={styles.backButton} activeOpacity={0.7} onPress={handleBack}>
            <Ionicons name="arrow-back" size={18} color={COLORS.primaryDark} />
          </TouchableOpacity>
          <View style={styles.headerTextContainer}>
            <Text style={styles.headerTitle}>Your day, your way</Text>
            <Text style={styles.headerSubtitle}>Personalise your escape · 5 of 5</Text>
          </View>
        </View>

        <View style={styles.progressBarBackground}>
          <View style={styles.progressBarFill} />
        </View>

        <View style={styles.imageContainer}>
          <Image
            source={{
              uri: 'https://images.unsplash.com/photo-1533089860892-a7c6f0a88666?q=80&w=1000&auto=format&fit=crop',
            }}
            style={styles.image}
            resizeMode="cover"
          />
        </View>

        <View style={styles.sectionContainer}>
          <Text style={styles.sectionCategory}>TRAVELLERS</Text>
          <Text style={styles.sectionTitle}>Who is joining you?</Text>
          <Text style={styles.sectionSubtitle}>We will estimate itinerary costs for your group size.</Text>
        </View>

        <View style={styles.counterContainer}>
          <TouchableOpacity
            style={[styles.counterButton, peopleCount <= 1 && { opacity: 0.45 }]}
            onPress={decrement}
            disabled={peopleCount <= 1}
            activeOpacity={0.7}
          >
            <Ionicons name="remove" size={20} color={COLORS.primary} />
          </TouchableOpacity>

          <View style={styles.countTextWrapper}>
            <Text style={styles.countNumber}>{peopleCount}</Text>
            <Text style={styles.countLabel}>{peopleCount === 1 ? 'person' : 'people'}</Text>
          </View>

          <TouchableOpacity
            style={[styles.counterButton, peopleCount >= 20 && { opacity: 0.45 }]}
            onPress={increment}
            disabled={peopleCount >= 20}
            activeOpacity={0.7}
          >
            <Ionicons name="add" size={20} color={COLORS.primary} />
          </TouchableOpacity>
        </View>

        <TouchableOpacity style={styles.createPlanButton} activeOpacity={0.85} onPress={handleNext}>
          <Text style={styles.createPlanButtonText}>Generate My Plan</Text>
          <Ionicons name="arrow-forward" size={18} color={COLORS.white} />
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
  scrollContent: {
    paddingHorizontal: 20,
    paddingBottom: 30,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 15,
    marginBottom: 15,
  },
  backButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.surface,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    marginRight: 15,
  },
  headerTextContainer: {
    flex: 1,
  },
  headerTitle: {
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.primaryDark,
    fontFamily: SERIF_FONT,
  },
  headerSubtitle: {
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
    width: '100%',
    height: '100%',
    backgroundColor: COLORS.primary,
  },
  imageContainer: {
    width: '100%',
    height: 175,
    borderRadius: 16,
    overflow: 'hidden',
    marginBottom: 20,
    backgroundColor: COLORS.border,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  sectionContainer: {
    marginBottom: 20,
  },
  sectionCategory: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.primary,
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 24,
    fontWeight: '700',
    color: COLORS.primaryDark,
    marginBottom: 4,
    fontFamily: SERIF_FONT,
  },
  sectionSubtitle: {
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  counterContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 25,
  },
  counterButton: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: COLORS.primarySoft,
    justifyContent: 'center',
    alignItems: 'center',
  },
  countTextWrapper: {
    alignItems: 'center',
    marginHorizontal: 35,
  },
  countNumber: {
    fontSize: 32,
    fontWeight: '700',
    color: COLORS.primaryDark,
    fontFamily: SERIF_FONT,
  },
  countLabel: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  createPlanButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 15,
  },
  createPlanButtonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '600',
    marginRight: 8,
  },
});
