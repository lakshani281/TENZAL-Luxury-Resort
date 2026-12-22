import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  Image,
  TouchableOpacity,
  Platform,
  StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { getAboutUs } from '../services/aboutApi';
import { COLORS, SERIF_FONT } from '../theme/tokens';

const RESORT_HERO_IMAGE =
  'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=900&q=80';

export default function AboutUsScreen({ onBack }) {
  const [about, setAbout] = useState(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');

  const loadAbout = useCallback(async () => {
    setIsLoading(true);
    setError('');
    try {
      const data = await getAboutUs();
      setAbout(data);
    } catch (err) {
      setError(err?.message || 'Unable to load resort story at the moment.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAbout();
  }, [loadAbout]);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />

      <View style={styles.topBar}>
        <TouchableOpacity style={styles.backBtn} onPress={onBack} activeOpacity={0.75}>
          <Ionicons name="arrow-back" size={18} color={COLORS.primaryDark} />
        </TouchableOpacity>
        <Text style={styles.topBarTitle}>About TENZAL</Text>
        <View style={{ width: 38 }} />
      </View>

      {isLoading ? (
        <View style={styles.center}>
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingText}>Loading resort story...</Text>
        </View>
      ) : error && !about ? (
        <View style={styles.center}>
          <Ionicons name="cloud-offline-outline" size={40} color={COLORS.primary} />
          <Text style={styles.errorText}>{error}</Text>
          <TouchableOpacity style={styles.retryBtn} onPress={loadAbout} activeOpacity={0.85}>
            <Text style={styles.retryBtnText}>Try Again</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.scroll} showsVerticalScrollIndicator={false}>
          <View style={styles.heroContainer}>
            <Image source={{ uri: RESORT_HERO_IMAGE }} style={styles.heroImage} />
            <View style={styles.heroOverlay}>
              <Text style={styles.heroTag}>HAPUTALE · SRI LANKA</Text>
              <Text style={styles.heroBrand}>TENZAL</Text>
            </View>
          </View>

          <View style={styles.contentCard}>
            <Text style={styles.title}>{about?.title || 'TENZAL Luxury Resort'}</Text>
            {about?.intro ? <Text style={styles.intro}>{about.intro}</Text> : null}

            <View style={styles.divider} />

            <Text style={styles.body}>
              {about?.content ||
                'Nestled in the hills of Haputale, TENZAL Luxury Resort blends panoramic Uva valley vistas with warm Sri Lankan hospitality.'}
            </Text>

            <View style={styles.highlightsBox}>
              <Text style={styles.highlightsHeader}>RESORT EXPERIENCE</Text>
              <Text style={styles.highlightItem}>• Panoramic Uva Valley & Highland Cloud Vistas</Text>
              <Text style={styles.highlightItem}>• Handcrafted Timber Suites & Private Verandas</Text>
              <Text style={styles.highlightItem}>• Hill-Country In-Room Dining & Artisan Ceylon Tea</Text>
              <Text style={styles.highlightItem}>• Curated Excursions to Lipton's Seat & Diyaluma Falls</Text>
            </View>

            <View style={styles.footerInfo}>
              <Text style={styles.footerLocation}>Dambatenne Road, Haputale 90160, Sri Lanka</Text>
              <Text style={styles.footerContact}>reservations@tenzal.com · +94 57 226 8000</Text>
            </View>
          </View>
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
    paddingTop: Platform.OS === 'android' ? StatusBar.currentHeight : 0,
  },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.borderLight,
    backgroundColor: COLORS.background,
  },
  backBtn: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  topBarTitle: {
    fontFamily: SERIF_FONT,
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.primaryDark,
  },
  scroll: {
    paddingBottom: 40,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 28,
  },
  loadingText: {
    marginTop: 12,
    fontSize: 13,
    color: COLORS.textSecondary,
  },
  errorText: {
    marginTop: 12,
    fontSize: 14,
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginBottom: 16,
  },
  retryBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 20,
    paddingVertical: 10,
    borderRadius: 12,
  },
  retryBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 13,
  },
  heroContainer: {
    height: 220,
    width: '100%',
    position: 'relative',
  },
  heroImage: {
    width: '100%',
    height: '100%',
    resizeMode: 'cover',
  },
  heroOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(24, 54, 66, 0.45)',
    justifyContent: 'flex-end',
    padding: 20,
  },
  heroTag: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 2,
    color: '#D1FAE5',
  },
  heroBrand: {
    fontFamily: SERIF_FONT,
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: 5,
    color: COLORS.white,
  },
  contentCard: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    marginTop: -20,
    padding: 24,
  },
  title: {
    fontFamily: SERIF_FONT,
    fontSize: 22,
    fontWeight: '700',
    color: COLORS.text,
  },
  intro: {
    fontSize: 13.5,
    fontWeight: '600',
    color: COLORS.primary,
    marginTop: 6,
    lineHeight: 20,
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.borderLight,
    marginVertical: 16,
  },
  body: {
    fontSize: 13.5,
    lineHeight: 22,
    color: COLORS.textSecondary,
  },
  highlightsBox: {
    backgroundColor: COLORS.primarySoft,
    borderRadius: 16,
    padding: 18,
    marginTop: 22,
    borderWidth: 1,
    borderColor: '#CEE4E8',
  },
  highlightsHeader: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1.5,
    color: COLORS.primary,
    marginBottom: 8,
  },
  highlightItem: {
    fontSize: 12.5,
    color: COLORS.primaryDark,
    marginVertical: 3,
    lineHeight: 19,
  },
  footerInfo: {
    marginTop: 24,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: COLORS.borderLight,
    alignItems: 'center',
  },
  footerLocation: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  footerContact: {
    fontSize: 11,
    color: COLORS.textMuted,
    marginTop: 4,
  },
});
