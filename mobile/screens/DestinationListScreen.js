import React, { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TextInput,
  ScrollView,
  StyleSheet,
  SafeAreaView,
  ActivityIndicator,
  RefreshControl,
  TouchableOpacity,
  Platform,
  StatusBar,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';

import DestinationCard from '../components/DestinationCard';
import CategoryFilter from '../components/CategoryFilter';
import BottomNavigation from '../components/BottomNavigation';
import { getDestinations, getDestinationCategories } from '../services/destinationApi';
import { COLORS, SERIF_FONT } from '../theme/tokens';

export default function DestinationListScreen({ onDestinationPress, onTabPress }) {
  const [destinations, setDestinations] = useState([]);
  const [categoryNames, setCategoryNames] = useState(['For you']);
  const [selectedCategory, setSelectedCategory] = useState('For you');
  const [searchText, setSearchText] = useState('');
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');

  const loadDestinations = useCallback(async (isRefresh = false) => {
    if (isRefresh) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError('');
    try {
      const [destRes, catRes] = await Promise.allSettled([
        getDestinations({ limit: 50 }),
        getDestinationCategories(),
      ]);

      if (destRes.status === 'fulfilled') {
        const list = destRes.value || [];
        setDestinations(list);

        if (catRes.status === 'fulfilled' && Array.isArray(catRes.value) && catRes.value.length > 0) {
          const names = catRes.value
            .map((c) => c.name)
            .filter(Boolean);
          setCategoryNames(['For you', ...Array.from(new Set(names))]);
        } else {
          const derived = Array.from(new Set(list.map((d) => d.category).filter(Boolean)));
          setCategoryNames(['For you', ...derived]);
        }
      } else {
        throw destRes.reason;
      }
    } catch (err) {
      setError(err?.message || 'Unable to load Haputale destinations from the resort server.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadDestinations(false);
  }, [loadDestinations]);

  const filteredDestinations = destinations.filter((place) => {
    const matchesCategory =
      selectedCategory === 'For you' ||
      String(place.category || '').toLowerCase() === selectedCategory.toLowerCase();

    const q = searchText.trim().toLowerCase();
    const matchesSearch =
      !q ||
      String(place.name || '').toLowerCase().includes(q) ||
      String(place.location || '').toLowerCase().includes(q);

    return matchesCategory && matchesSearch;
  });

  const featuredDestination = filteredDestinations.length > 0 ? filteredDestinations[0] : null;
  const otherDestinations = filteredDestinations.slice(1);

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={COLORS.background} />
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => loadDestinations(true)}
            tintColor={COLORS.primary}
          />
        }
      >
        <View style={styles.header}>
          <Text style={styles.brand}>TENZAL</Text>
          <View style={styles.headerContent}>
            <Text style={styles.heading}>Around Haputale</Text>
            <Text style={styles.subtitle}>
              Authentic highland experiences, close by.
            </Text>
          </View>
        </View>

        <View style={styles.searchContainer}>
          <Ionicons name="search-outline" size={18} color={COLORS.textSecondary} style={{ marginRight: 9 }} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search destinations or locations..."
            placeholderTextColor={COLORS.textMuted}
            value={searchText}
            onChangeText={setSearchText}
          />
          {searchText.length > 0 && (
            <TouchableOpacity onPress={() => setSearchText('')}>
              <Ionicons name="close-circle" size={18} color={COLORS.textMuted} />
            </TouchableOpacity>
          )}
        </View>

        <CategoryFilter
          categories={categoryNames}
          selectedCategory={selectedCategory}
          onSelectCategory={setSelectedCategory}
        />

        {loading ? (
          <View style={styles.centerBox}>
            <ActivityIndicator size="large" color={COLORS.primary} />
            <Text style={styles.statusText}>Discovering highland destinations...</Text>
          </View>
        ) : error ? (
          <View style={styles.errorBox}>
            <Ionicons name="cloud-offline-outline" size={28} color={COLORS.danger} />
            <Text style={styles.errorText}>{error}</Text>
            <TouchableOpacity style={styles.retryBtn} onPress={() => loadDestinations(false)}>
              <Text style={styles.retryBtnText}>Retry</Text>
            </TouchableOpacity>
          </View>
        ) : filteredDestinations.length === 0 ? (
          <View style={styles.centerBox}>
            <Ionicons name="compass-outline" size={34} color={COLORS.textMuted} />
            <Text style={styles.statusText}>No destinations match your search.</Text>
          </View>
        ) : (
          <>
            {featuredDestination && (
              <View style={styles.featuredContainer}>
                <DestinationCard
                  destination={featuredDestination}
                  onPress={() => onDestinationPress?.(featuredDestination)}
                />
              </View>
            )}

            <View style={styles.destinationGrid}>
              {otherDestinations.map((place) => (
                <View key={place.id} style={styles.gridItem}>
                  <DestinationCard
                    destination={place}
                    onPress={() => onDestinationPress?.(place)}
                  />
                </View>
              ))}
            </View>
          </>
        )}

        <Text style={styles.footerNote}>
          Discover the beauty of Sri Lanka's Uva highlands.
        </Text>
      </ScrollView>

      <BottomNavigation activeTab="Explore" onTabPress={onTabPress} />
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
    paddingTop: 18,
    paddingBottom: 20,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    marginBottom: 20,
  },
  brand: {
    color: COLORS.primary,
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 2,
    marginRight: 14,
  },
  headerContent: {
    flex: 1,
  },
  heading: {
    fontSize: 24,
    fontWeight: '700',
    color: COLORS.text,
    fontFamily: SERIF_FONT,
  },
  subtitle: {
    color: COLORS.textMuted,
    fontSize: 11.5,
    marginTop: 3,
  },
  searchContainer: {
    height: 46,
    marginHorizontal: 19,
    marginBottom: 14,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: 13,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 13,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: COLORS.text,
  },
  featuredContainer: {
    marginTop: 10,
    paddingHorizontal: 19,
  },
  destinationGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    paddingHorizontal: 19,
  },
  gridItem: {
    width: '48%',
  },
  centerBox: {
    paddingVertical: 48,
    alignItems: 'center',
    paddingHorizontal: 24,
  },
  statusText: {
    color: COLORS.textSecondary,
    marginTop: 12,
    fontSize: 13.5,
    textAlign: 'center',
  },
  errorBox: {
    marginHorizontal: 19,
    marginTop: 20,
    backgroundColor: '#FFF5F5',
    borderWidth: 1,
    borderColor: '#FEB2B2',
    borderRadius: 14,
    padding: 18,
    alignItems: 'center',
  },
  errorText: {
    color: COLORS.danger,
    fontSize: 13,
    textAlign: 'center',
    marginVertical: 10,
  },
  retryBtn: {
    backgroundColor: COLORS.primary,
    paddingHorizontal: 18,
    paddingVertical: 8,
    borderRadius: 10,
  },
  retryBtnText: {
    color: COLORS.white,
    fontWeight: '700',
    fontSize: 13,
  },
  footerNote: {
    fontSize: 10.5,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: 10,
    marginBottom: 12,
  },
});
