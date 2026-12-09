import { Pressable, StyleSheet, View } from 'react-native';

import { Palette, Radius, Spacing } from '@/theme';
import { AppText } from './text';

export interface PaginationProps {
  currentPage: number;
  totalPages: number;
  onPageChange: (page: number) => void;
  disabled?: boolean;
  accessibilityLabel?: string;
}

function getVisiblePages(currentPage: number, totalPages: number): number[] {
  const pageCount = Math.min(totalPages, 5);
  const firstPage = Math.max(
    1,
    Math.min(currentPage - Math.floor(pageCount / 2), totalPages - pageCount + 1),
  );
  return Array.from({ length: pageCount }, (_, index) => firstPage + index);
}

export function Pagination({
  currentPage,
  totalPages,
  onPageChange,
  disabled = false,
  accessibilityLabel = 'Pagination',
}: PaginationProps) {
  if (totalPages < 1) return null;

  const visiblePages = getVisiblePages(currentPage, totalPages);
  const previousDisabled = currentPage <= 1 || disabled;
  const nextDisabled = currentPage >= totalPages || disabled;

  return (
    <View style={styles.container} accessibilityLabel={accessibilityLabel}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Previous page"
        accessibilityState={{ disabled: previousDisabled }}
        disabled={previousDisabled}
        onPress={() => onPageChange(currentPage - 1)}
        style={({ pressed }) => [
          styles.button,
          previousDisabled && styles.disabledButton,
          pressed && styles.pressed,
        ]}
      >
        <AppText variant="small">‹</AppText>
      </Pressable>
      {visiblePages.map((page) => {
        const isCurrentPage = page === currentPage;
        return (
          <Pressable
            key={page}
            accessibilityRole="button"
            accessibilityLabel={`Page ${page}`}
            accessibilityState={{ selected: isCurrentPage, disabled }}
            disabled={disabled}
            onPress={() => onPageChange(page)}
            style={({ pressed }) => [
              styles.button,
              isCurrentPage && styles.activeButton,
              disabled && styles.disabledButton,
              pressed && styles.pressed,
            ]}
          >
            <AppText variant="small" color={isCurrentPage ? Palette.surface : Palette.ink}>
              {page}
            </AppText>
          </Pressable>
        );
      })}
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Next page"
        accessibilityState={{ disabled: nextDisabled }}
        disabled={nextDisabled}
        onPress={() => onPageChange(currentPage + 1)}
        style={({ pressed }) => [
          styles.button,
          nextDisabled && styles.disabledButton,
          pressed && styles.pressed,
        ]}
      >
        <AppText variant="small">›</AppText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.one,
    marginTop: Spacing.three,
  },
  button: {
    minWidth: 40,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: Radius.small,
    backgroundColor: Palette.sand,
  },
  activeButton: { backgroundColor: Palette.orange },
  disabledButton: { opacity: 0.4 },
  pressed: { opacity: 0.72 },
});
