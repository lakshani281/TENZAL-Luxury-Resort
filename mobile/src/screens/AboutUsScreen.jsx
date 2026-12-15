/**
 * Customer Mobile About Us Screen
 * TENZAL Luxury Resort - User Management & About Us Module | Student ID: 22CIS0274
 */

import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ActivityIndicator,
  SafeAreaView,
  ScrollView,
  Image,
} from 'react-native';
import mobileAuthApi from '../api/mobileAuthApi';

export default function AboutUsScreen() {
  const [about, setAbout] = useState(null);
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    loadAbout();
  }, []);

  const loadAbout = async () => {
    setIsLoading(true);
    try {
      const data = await mobileAuthApi.getAboutUs();
      setAbout(data);
    } catch {
      // Default fallback
      setAbout({
        title: 'TENZAL Luxury Boutique Resort',
        intro: 'A quiet boutique retreat in the hills of Haputale, Sri Lanka.',
        content:
          'Nestled amidst the emerald slopes of Haputale, TENZAL Luxury Boutique Resort is a tranquil sanctuary of serenity and elegance. Perched high above the clouds with panoramic vistas of the rolling Uva valley, we combine authentic Sri Lankan hospitality with refined contemporary luxury. Every suite is thoughtfully curated with local timber furnishings, deep-soaking bathtubs, private misty balconies, and warm personalized service.',
      });
    } finally {
      setIsLoading(false);
    }
  };

  if (isLoading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator size="large" color="#275965" />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scroll}>
        {/* Hero Photo Banner */}
        <View style={styles.heroContainer}>
          <Image
            source={{
              uri: 'https://images.unsplash.com/photo-1590490360182-c33d57733427?auto=format&fit=crop&w=800&q=80',
            }}
            style={styles.heroImage}
          />
          <View style={styles.heroOverlay}>
            <Text style={styles.heroTag}>HAPUTALE · SRI LANKA</Text>
            <Text style={styles.heroBrand}>TENZAL</Text>
          </View>
        </View>

        {/* Content Card */}
        <View style={styles.contentCard}>
          <Text style={styles.title}>{about?.title || 'About Us'}</Text>
          <Text style={styles.intro}>{about?.intro}</Text>

          <View style={styles.divider} />

          <Text style={styles.body}>{about?.content}</Text>

          {/* Luxury Highlights */}
          <View style={styles.highlightsBox}>
            <Text style={styles.highlightsHeader}>RESORT EXPERIENCE</Text>
            <Text style={styles.highlightItem}>• 360° Panoramic Uva Valley & Mountain Cloud Vistas</Text>
            <Text style={styles.highlightItem}>• Handcrafted Timber Architecture & Teak Verandas</Text>
            <Text style={styles.highlightItem}>• Organic Hill-Country Dining & Artisan High Tea</Text>
            <Text style={styles.highlightItem}>• Guided Excursions to Lipton’s Seat & Diyaluma Falls</Text>
          </View>

          <View style={styles.footerInfo}>
            <Text style={styles.footerLocation}>Dambatenne Road, Haputale 90160</Text>
            <Text style={styles.footerContact}>reservations@tenzal.com | +94 57 226 8000</Text>
          </View>
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#f8f8f6',
  },
  scroll: {
    paddingBottom: 40,
  },
  center: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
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
    backgroundColor: 'rgba(17, 42, 49, 0.45)',
    justifyContent: 'flex-end',
    padding: 20,
  },
  heroTag: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 2,
    color: '#a7f3d0',
  },
  heroBrand: {
    fontFamily: 'serif',
    fontSize: 28,
    fontWeight: 'bold',
    letterSpacing: 5,
    color: '#ffffff',
  },
  contentCard: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    marginTop: -20,
    padding: 24,
    shadowColor: '#000',
    shadowOpacity: 0.08,
    shadowRadius: 10,
    elevation: 4,
  },
  title: {
    fontFamily: 'serif',
    fontSize: 22,
    fontWeight: 'bold',
    color: '#0f172a',
  },
  intro: {
    fontSize: 13,
    fontWeight: '600',
    color: '#275965',
    marginTop: 4,
  },
  divider: {
    height: 1,
    backgroundColor: '#f1f5f9',
    marginVertical: 16,
  },
  body: {
    fontSize: 13,
    lineHeight: 22,
    color: '#475569',
  },
  highlightsBox: {
    backgroundColor: '#f0fdfa',
    borderRadius: 16,
    padding: 18,
    marginTop: 20,
    borderWidth: 1,
    borderColor: '#ccfbf1',
  },
  highlightsHeader: {
    fontSize: 10,
    fontWeight: 'bold',
    letterSpacing: 1.5,
    color: '#0f766e',
    marginBottom: 8,
  },
  highlightItem: {
    fontSize: 12,
    color: '#134e4a',
    marginVertical: 3,
    lineHeight: 18,
  },
  footerInfo: {
    marginTop: 24,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: '#f1f5f9',
    alignItems: 'center',
  },
  footerLocation: {
    fontSize: 11,
    fontWeight: '600',
    color: '#64748b',
  },
  footerContact: {
    fontSize: 10,
    color: '#94a3b8',
    marginTop: 4,
  },
});
