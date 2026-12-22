import React from 'react';
import {
  View,
  Text,
  ScrollView,
  TouchableOpacity,
  StyleSheet,
  SafeAreaView,
  Platform,
  StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BottomNavigation from '../components/BottomNavigation';
import { COLORS, SERIF_FONT } from '../theme/tokens';

export default function HomeScreen({
  isLoggedIn = false,
  authUser = null,
  onTabPress,
  onOpenFoodMenu,
  onOpenExplore,
  onOpenPlan,
  onOpenRooms,
  onOpenMyBookings,
  onOpenAbout,
  onOpenLogin,
}) {
  const guestName = authUser?.name ? authUser.name.split(' ')[0] : 'Guest';

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.header}>
          <View style={{ flex: 1 }}>
            <Text style={styles.brand}>TENZAL LUXURY RESORT</Text>
            <Text style={styles.heading}>
              {isLoggedIn ? `Welcome back, ${guestName}` : 'Highland Sanctuary'}
            </Text>
            <Text style={styles.subtitle}>
              Haputale, Sri Lanka · Curated stays, dining & experiences
            </Text>
          </View>
          {!isLoggedIn && (
            <TouchableOpacity
              style={styles.signInPill}
              activeOpacity={0.8}
              onPress={onOpenLogin}
            >
              <Text style={styles.signInPillText}>Sign in</Text>
            </TouchableOpacity>
          )}
        </View>

        {/* Primary Entry Point: In-Room Dining */}
        <TouchableOpacity
          style={styles.featuredCard}
          activeOpacity={0.88}
          onPress={onOpenFoodMenu}
        >
          <View style={styles.featuredBadge}>
            <Ionicons name="restaurant-outline" size={14} color={COLORS.primary} />
            <Text style={styles.featuredBadgeText}>IN-ROOM DINING</Text>
          </View>
          <Text style={styles.featuredTitle}>Order from the TENZAL Kitchen</Text>
          <Text style={styles.featuredDesc}>
            Explore daily chef specials, highland cuisine, and Ceylon tea delivered directly to your room.
          </Text>
          <View style={styles.featuredAction}>
            <Text style={styles.featuredActionText}>Open Food Menu</Text>
            <Ionicons name="arrow-forward" size={16} color={COLORS.white} />
          </View>
        </TouchableOpacity>

        {/* Quick Navigation Grid */}
        <Text style={styles.sectionTitle}>Explore the Resort</Text>
        <View style={styles.grid}>
          <TouchableOpacity style={styles.quickCard} activeOpacity={0.85} onPress={onOpenRooms}>
            <View style={styles.iconCircle}>
              <Ionicons name="bed-outline" size={22} color={COLORS.primary} />
            </View>
            <Text style={styles.cardTitle}>Rooms & Suites</Text>
            <Text style={styles.cardDesc}>Browse highland & valley view suites</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.quickCard} activeOpacity={0.85} onPress={onOpenMyBookings}>
            <View style={styles.iconCircle}>
              <Ionicons name="key-outline" size={22} color={COLORS.primary} />
            </View>
            <Text style={styles.cardTitle}>My Bookings</Text>
            <Text style={styles.cardDesc}>Manage your upcoming stays & history</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.quickCard} activeOpacity={0.85} onPress={onOpenExplore}>
            <View style={styles.iconCircle}>
              <Ionicons name="compass-outline" size={22} color={COLORS.primary} />
            </View>
            <Text style={styles.cardTitle}>Around Haputale</Text>
            <Text style={styles.cardDesc}>Waterfalls, tea estates & viewpoints</Text>
          </TouchableOpacity>

          <TouchableOpacity style={styles.quickCard} activeOpacity={0.85} onPress={onOpenPlan}>
            <View style={styles.iconCircle}>
              <Ionicons name="calendar-outline" size={22} color={COLORS.primary} />
            </View>
            <Text style={styles.cardTitle}>Plan My Day</Text>
            <Text style={styles.cardDesc}>Build a personalized highland itinerary</Text>
          </TouchableOpacity>
        </View>

        {/* Resort Story Card */}
        <TouchableOpacity style={styles.storyCard} activeOpacity={0.85} onPress={onOpenAbout}>
          <View style={styles.storyIconWrap}>
            <Ionicons name="leaf-outline" size={20} color={COLORS.primary} />
          </View>
          <View style={{ flex: 1 }}>
            <Text style={styles.storyTitle}>Our Story & Philosophy</Text>
            <Text style={styles.storyDesc}>
              Discover TENZAL's highland heritage in Dambatenne, Haputale
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={COLORS.textMuted} />
        </TouchableOpacity>
      </ScrollView>

      <BottomNavigation activeTab="Home" onTabPress={onTabPress} />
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
    paddingTop: 20,
    paddingBottom: 24,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    marginBottom: 22,
    gap: 10,
  },
  brand: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2,
    marginBottom: 6,
  },
  heading: {
    fontSize: 26,
    fontWeight: '700',
    color: COLORS.text,
    fontFamily: SERIF_FONT,
  },
  subtitle: {
    color: COLORS.textMuted,
    fontSize: 12,
    marginTop: 4,
  },
  signInPill: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  signInPillText: {
    color: COLORS.primary,
    fontSize: 12,
    fontWeight: '700',
  },
  featuredCard: {
    backgroundColor: COLORS.primaryDark,
    borderRadius: 18,
    padding: 20,
    marginBottom: 24,
  },
  featuredBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: COLORS.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12,
    marginBottom: 12,
  },
  featuredBadgeText: {
    color: COLORS.primary,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 1,
    marginLeft: 6,
  },
  featuredTitle: {
    color: COLORS.white,
    fontSize: 21,
    fontWeight: '700',
    fontFamily: SERIF_FONT,
    marginBottom: 8,
  },
  featuredDesc: {
    color: '#D4DCD9',
    fontSize: 13,
    lineHeight: 20,
    marginBottom: 16,
  },
  featuredAction: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: COLORS.primary,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
  },
  featuredActionText: {
    color: COLORS.white,
    fontSize: 13,
    fontWeight: '700',
    marginRight: 8,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.text,
    fontFamily: SERIF_FONT,
    marginBottom: 14,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
  },
  quickCard: {
    width: '48%',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 15,
    padding: 15,
    marginBottom: 14,
  },
  iconCircle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
    marginBottom: 4,
  },
  cardDesc: {
    fontSize: 11,
    color: COLORS.textSecondary,
    lineHeight: 16,
  },
  storyCard: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 15,
    padding: 15,
    gap: 12,
    marginTop: 2,
  },
  storyIconWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  storyTitle: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.text,
  },
  storyDesc: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
});
