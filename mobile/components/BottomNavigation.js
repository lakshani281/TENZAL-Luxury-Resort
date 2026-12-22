import React from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  Platform,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { COLORS } from '../theme/tokens';

const NAV_ITEMS = [
  { label: 'Home', icon: 'home-outline', activeIcon: 'home' },
  { label: 'Rooms', icon: 'bed-outline', activeIcon: 'bed' },
  { label: 'Explore', icon: 'compass-outline', activeIcon: 'compass' },
  { label: 'Plan', icon: 'calendar-outline', activeIcon: 'calendar' },
  { label: 'Profile', icon: 'person-outline', activeIcon: 'person' },
];

export default function BottomNavigation({
  activeTab = 'Home',
  onTabPress,
}) {
  const insets = useSafeAreaInsets();
  const bottomPad = Platform.OS === 'web' ? 6 : Math.max(insets.bottom, 6);

  return (
    <View style={[styles.container, { paddingBottom: bottomPad, height: 60 + bottomPad }]}>
      {NAV_ITEMS.map((item) => {
        const isActive = activeTab === item.label;

        return (
          <TouchableOpacity
            key={item.label}
            style={styles.navItem}
            onPress={() => onTabPress?.(item.label)}
            activeOpacity={0.75}
            accessibilityRole="tab"
            accessibilityState={{ selected: isActive }}
            accessibilityLabel={item.label}
          >
            {isActive && <View style={styles.indicator} />}

            <Ionicons
              name={isActive ? item.activeIcon : item.icon}
              size={21}
              color={isActive ? COLORS.primary : COLORS.textMuted}
            />

            <Text style={[styles.label, isActive && styles.activeLabel]}>
              {item.label}
            </Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'center',
    paddingTop: 4,
  },
  navItem: {
    flex: 1,
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  indicator: {
    position: 'absolute',
    top: -4,
    width: 28,
    height: 3,
    backgroundColor: COLORS.primary,
    borderRadius: 4,
  },
  label: {
    fontSize: 10,
    color: COLORS.textMuted,
    marginTop: 3,
    fontWeight: '500',
  },
  activeLabel: {
    color: COLORS.primary,
    fontWeight: '700',
  },
});
