import React, { useState } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Image,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  ScrollView,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SERIF_FONT } from '../theme/tokens';

const INTEREST_OPTIONS = [
  { id: 'Nature', label: 'Nature', icon: 'leaf-outline' },
  { id: 'Adventure', label: 'Adventure', icon: 'trail-sign-outline' },
  { id: 'Culture', label: 'Culture', icon: 'business-outline' },
  { id: 'History', label: 'History', icon: 'library-outline' },
  { id: 'Food', label: 'Food', icon: 'restaurant-outline' },
  { id: 'Relaxation', label: 'Relaxation', icon: 'heart-outline' },
];

export default function PlanMyDayInterestsScreen({
  navigation,
  initialInterests = ['Nature', 'Food'],
  onNext,
  onBack,
}) {
  const [selectedInterests, setSelectedInterests] = useState(
    Array.isArray(initialInterests) && initialInterests.length > 0 ? initialInterests : ['Nature', 'Food']
  );
  const [error, setError] = useState('');

  const toggleInterest = (id) => {
    setError('');
    if (selectedInterests.includes(id)) {
      setSelectedInterests(selectedInterests.filter((item) => item !== id));
    } else {
      setSelectedInterests([...selectedInterests, id]);
    }
  };

  const handleBack = () => {
    if (onBack) onBack();
    else if (navigation?.goBack) navigation.goBack();
  };

  const handleNext = () => {
    if (selectedInterests.length === 0) {
      setError('Please choose at least one interest so we can tailor your itinerary.');
      return;
    }
    if (onNext) onNext(selectedInterests);
    else if (navigation?.navigate) navigation.navigate('Travel');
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
            <Text style={styles.headerSubtitle}>Personalise your escape · 3 of 5</Text>
          </View>
        </View>

        <View style={styles.progressBarBackground}>
          <View style={styles.progressBarFill} />
        </View>

        <View style={styles.imageContainer}>
          <Image
            source={{
              uri: 'https://images.pexels.com/photos/3225517/pexels-photo-3225517.jpeg?auto=compress&cs=tinysrgb&w=800',
            }}
            style={styles.image}
            resizeMode="cover"
          />
        </View>

        <View style={styles.sectionContainer}>
          <Text style={styles.sectionCategory}>YOUR INTERESTS</Text>
          <Text style={styles.sectionTitle}>What feels good today?</Text>
          <Text style={styles.sectionSubtitle}>Choose one or more themes for your Haputale itinerary.</Text>
        </View>

        <View style={styles.gridContainer}>
          {INTEREST_OPTIONS.map((item) => {
            const isSelected = selectedInterests.includes(item.id);
            return (
              <TouchableOpacity
                key={item.id}
                style={[styles.optionCard, isSelected && styles.selectedOptionCard]}
                activeOpacity={0.8}
                onPress={() => toggleInterest(item.id)}
              >
                <Ionicons
                  name={item.icon}
                  size={18}
                  color={isSelected ? COLORS.primary : COLORS.textSecondary}
                  style={styles.optionIcon}
                />
                <Text style={[styles.optionText, isSelected && styles.selectedOptionText]}>
                  {item.label}
                </Text>
                {isSelected && (
                  <View style={styles.checkIcon}>
                    <Ionicons name="checkmark" size={14} color={COLORS.primary} />
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>

        {error ? <Text style={styles.errorText}>{error}</Text> : null}

        <TouchableOpacity style={styles.continueButton} activeOpacity={0.85} onPress={handleNext}>
          <Text style={styles.continueButtonText}>Continue</Text>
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
    width: '60%',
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
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  optionCard: {
    width: '48%',
    backgroundColor: COLORS.surface,
    borderRadius: 14,
    paddingVertical: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 12,
    position: 'relative',
  },
  selectedOptionCard: {
    backgroundColor: COLORS.primarySoft,
    borderColor: COLORS.primary,
    borderWidth: 1.5,
  },
  optionIcon: {
    marginRight: 7,
  },
  optionText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.text,
  },
  selectedOptionText: {
    color: COLORS.primaryDark,
    fontWeight: '700',
  },
  checkIcon: {
    position: 'absolute',
    top: 8,
    right: 10,
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 12.5,
    marginBottom: 12,
  },
  continueButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 14,
    paddingVertical: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  continueButtonText: {
    color: COLORS.white,
    fontSize: 16,
    fontWeight: '600',
    marginRight: 8,
  },
});
