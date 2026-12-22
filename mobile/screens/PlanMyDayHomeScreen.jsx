import React from 'react';
import {
  StyleSheet,
  Text,
  View,
  ImageBackground,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BottomNavigation from '../components/BottomNavigation';
import { COLORS, SERIF_FONT } from '../theme/tokens';

export default function PlanMyDayHomeScreen({ navigation, onNavigateToForm, onBack, onTabPress }) {
  const handlePressCreatePlan = () => {
    if (onNavigateToForm) {
      onNavigateToForm();
    } else if (navigation && navigation.navigate) {
      navigation.navigate('PlanMyDayForm');
    }
  };

  const handleBack = () => {
    if (onBack) {
      onBack();
    } else if (navigation && navigation.goBack) {
      navigation.goBack();
    }
  };

  return (
    <View style={styles.container}>
      <StatusBar barStyle="light-content" translucent backgroundColor="transparent" />
      <ImageBackground
        source={{
          uri: 'https://images.unsplash.com/photo-1432405972618-c60b0225b8f9?q=80&w=1000&auto=format&fit=crop',
        }}
        style={styles.backgroundImage}
        resizeMode="cover"
      >
        <View style={styles.overlay}>
          <SafeAreaView style={styles.safeArea}>
            <View style={styles.header}>
              <TouchableOpacity style={styles.backButton} activeOpacity={0.7} onPress={handleBack}>
                <Ionicons name="arrow-back" size={18} color={COLORS.primaryDark} />
              </TouchableOpacity>
            </View>

            <View style={styles.contentContainer}>
              <Text style={styles.subtitle}>PERSONALISED BY YOU</Text>
              <Text style={styles.title}>{'Your day,\nyour way'}</Text>
              <Text style={styles.description}>
                Curate a bespoke Haputale highland itinerary tailored to your pace, budget, and interests.
              </Text>

              <TouchableOpacity
                style={styles.createButton}
                activeOpacity={0.85}
                onPress={handlePressCreatePlan}
              >
                <Text style={styles.buttonText}>Create my plan</Text>
                <Ionicons name="arrow-forward" size={16} color={COLORS.primaryDark} />
              </TouchableOpacity>
            </View>

            <BottomNavigation activeTab="Plan" onTabPress={onTabPress} />
          </SafeAreaView>
        </View>
      </ImageBackground>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
    ...(Platform.OS === 'web' && {
      height: '100vh',
      overflow: 'hidden',
    }),
  },
  backgroundImage: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  overlay: {
    flex: 1,
    backgroundColor: 'rgba(18, 40, 48, 0.42)',
  },
  safeArea: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 35 : 15,
  },
  backButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  contentContainer: {
    flex: 1,
    justifyContent: 'flex-end',
    paddingHorizontal: 24,
    paddingBottom: 30,
  },
  subtitle: {
    color: '#D1FAE5',
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 1.8,
    marginBottom: 8,
    textTransform: 'uppercase',
  },
  title: {
    color: COLORS.white,
    fontSize: 34,
    fontWeight: '700',
    fontFamily: SERIF_FONT,
    lineHeight: 40,
    marginBottom: 10,
  },
  description: {
    color: '#E2E8F0',
    fontSize: 14,
    lineHeight: 21,
    marginBottom: 22,
  },
  createButton: {
    backgroundColor: COLORS.white,
    paddingVertical: 13,
    paddingHorizontal: 22,
    borderRadius: 25,
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    elevation: 4,
  },
  buttonText: {
    color: COLORS.primaryDark,
    fontSize: 14,
    fontWeight: '700',
    marginRight: 8,
  },
});
