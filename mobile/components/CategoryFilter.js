import React from 'react';
import {
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
} from 'react-native';
import { COLORS } from '../theme/tokens';

const DEFAULT_CATEGORIES = ['For you', 'Nature', 'Culture', 'History', 'Adventure', 'Scenic'];

export default function CategoryFilter({
  categories = DEFAULT_CATEGORIES,
  selectedCategory,
  onSelectCategory,
}) {
  const list = Array.isArray(categories) && categories.length > 0 ? categories : DEFAULT_CATEGORIES;

  return (
    <ScrollView
      horizontal
      showsHorizontalScrollIndicator={false}
      contentContainerStyle={styles.container}
    >
      {list.map((category) => {
        const isSelected = selectedCategory === category;

        return (
          <TouchableOpacity
            key={category}
            onPress={() => onSelectCategory(category)}
            style={[
              styles.button,
              isSelected && styles.activeButton,
            ]}
            activeOpacity={0.8}
          >
            <Text
              style={[
                styles.text,
                isSelected && styles.activeText,
              ]}
            >
              {category}
            </Text>
          </TouchableOpacity>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    paddingHorizontal: 19,
    paddingVertical: 5,
  },
  button: {
    paddingHorizontal: 17,
    paddingVertical: 10,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surface,
    marginRight: 9,
  },
  activeButton: {
    backgroundColor: COLORS.primary,
    borderColor: COLORS.primary,
  },
  text: {
    fontSize: 12,
    color: COLORS.textSecondary,
    fontWeight: '600',
  },
  activeText: {
    color: COLORS.white,
  },
});
