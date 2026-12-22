import React from 'react';
import {
  View,
  Text,
  ScrollView,
  ImageBackground,
  TouchableOpacity,
  StyleSheet,
  Linking,
  Alert,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, SERIF_FONT } from '../theme/tokens';

export default function DestinationDetailsScreen({ destination, onBack }) {
  if (!destination) {
    return (
      <View style={styles.emptyWrap}>
        <Text style={styles.emptyText}>Destination not found.</Text>
        <TouchableOpacity style={styles.fallbackBtn} onPress={onBack}>
          <Text style={styles.fallbackBtnText}>Back to Explore</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const openDirections = async () => {
    const url = `https://www.google.com/maps/dir/?api=1&destination=${destination.latitude},${destination.longitude}`;
    try {
      await Linking.openURL(url);
    } catch {
      Alert.alert('Navigation Unavailable', 'Unable to open Google Maps on this device.');
    }
  };

  return (
    <View style={styles.container}>
      <ScrollView showsVerticalScrollIndicator={false}>
        <ImageBackground
          source={destination.image}
          style={styles.coverImage}
          resizeMode="cover"
        >
          <TouchableOpacity
            style={styles.backButton}
            onPress={onBack}
            activeOpacity={0.8}
          >
            <Ionicons name="arrow-back" size={20} color={COLORS.primaryDark} />
          </TouchableOpacity>

          <View style={styles.imageOverlay} />

          <View style={styles.coverContent}>
            <Text style={styles.category}>{destination.category}</Text>
            <Text style={styles.title}>{destination.name}</Text>
          </View>
        </ImageBackground>

        <View style={styles.content}>
          <Text style={styles.sectionTitle}>About this place</Text>
          <Text style={styles.description}>{destination.description}</Text>

          <View style={styles.infoCard}>
            <View style={styles.infoItem}>
              <View style={styles.infoIconCircle}>
                <Ionicons name="location-outline" size={20} color={COLORS.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.infoLabel}>Location</Text>
                <Text style={styles.infoValue}>{destination.location}</Text>
              </View>
            </View>

            <View style={styles.divider} />

            <View style={styles.infoItem}>
              <View style={styles.infoIconCircle}>
                <Ionicons name="car-outline" size={20} color={COLORS.primary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.infoLabel}>Distance from TENZAL</Text>
                <Text style={styles.infoValue}>{destination.distance}</Text>
              </View>
            </View>
          </View>

          <Text style={styles.sectionTitle}>Coordinates</Text>
          <TouchableOpacity style={styles.mapPlaceholder} onPress={openDirections} activeOpacity={0.85}>
            <Ionicons name="map-outline" size={28} color={COLORS.primary} />
            <Text style={styles.mapText}>{destination.name}</Text>
            <Text style={styles.mapSubtext}>
              {Number(destination.latitude).toFixed(4)}, {Number(destination.longitude).toFixed(4)}
            </Text>
          </TouchableOpacity>

          <View style={styles.notice}>
            <Text style={styles.noticeTitle}>Plan before you go</Text>
            <Text style={styles.noticeText}>
              Highland mist can roll in quickly around Haputale. Check local weather and speak with TENZAL concierge for tuk-tuk or car arrangements.
            </Text>
          </View>
        </View>
      </ScrollView>

      <View style={styles.bottomContainer}>
        <TouchableOpacity
          style={styles.directionsButton}
          onPress={openDirections}
          activeOpacity={0.85}
        >
          <Ionicons name="navigate-outline" size={18} color={COLORS.white} />
          <Text style={styles.directionsText}>Get Directions</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: COLORS.background,
  },
  emptyWrap: {
    flex: 1,
    backgroundColor: COLORS.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  emptyText: {
    color: COLORS.text,
    fontSize: 15,
    marginBottom: 14,
  },
  fallbackBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 10,
    borderRadius: 10,
  },
  fallbackBtnText: {
    color: COLORS.white,
    fontWeight: '700',
  },
  coverImage: {
    height: 320,
    justifyContent: 'flex-end',
    backgroundColor: '#D9DED9',
  },
  imageOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0,0,0,0.32)',
  },
  backButton: {
    position: 'absolute',
    top: Platform.OS === 'android' ? 46 : 54,
    left: 20,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.surface,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  coverContent: {
    padding: 22,
    zIndex: 1,
  },
  category: {
    color: COLORS.white,
    fontSize: 11.5,
    fontWeight: '700',
    marginBottom: 6,
    textTransform: 'uppercase',
    letterSpacing: 1.5,
  },
  title: {
    color: COLORS.white,
    fontSize: 28,
    fontWeight: '700',
    fontFamily: SERIF_FONT,
  },
  content: {
    padding: 20,
    paddingBottom: 30,
  },
  sectionTitle: {
    fontSize: 19,
    fontWeight: '700',
    color: COLORS.text,
    fontFamily: SERIF_FONT,
    marginBottom: 10,
    marginTop: 10,
  },
  description: {
    color: COLORS.textSecondary,
    fontSize: 14,
    lineHeight: 22,
  },
  infoCard: {
    backgroundColor: COLORS.surface,
    borderRadius: 15,
    padding: 16,
    marginTop: 20,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  infoItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    gap: 12,
  },
  infoIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 12,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  infoLabel: {
    color: COLORS.textMuted,
    fontSize: 11,
    marginBottom: 2,
  },
  infoValue: {
    color: COLORS.text,
    fontSize: 14,
    fontWeight: '600',
  },
  divider: {
    height: 1,
    backgroundColor: COLORS.borderLight,
    marginVertical: 8,
  },
  mapPlaceholder: {
    height: 130,
    backgroundColor: COLORS.primarySoft,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#CEE4E8',
  },
  mapText: {
    color: COLORS.text,
    fontWeight: '700',
    marginTop: 6,
    fontSize: 14,
  },
  mapSubtext: {
    color: COLORS.textSecondary,
    fontSize: 11,
    marginTop: 3,
  },
  notice: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: 13,
    padding: 16,
    marginTop: 20,
  },
  noticeTitle: {
    color: COLORS.primary,
    fontWeight: '700',
    fontSize: 13.5,
    marginBottom: 6,
  },
  noticeText: {
    color: COLORS.textSecondary,
    fontSize: 12.5,
    lineHeight: 19,
  },
  bottomContainer: {
    paddingHorizontal: 20,
    paddingVertical: 13,
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  directionsButton: {
    backgroundColor: COLORS.primary,
    borderRadius: 13,
    paddingVertical: 15,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  directionsText: {
    color: COLORS.white,
    fontSize: 15,
    fontWeight: '700',
  },
});
