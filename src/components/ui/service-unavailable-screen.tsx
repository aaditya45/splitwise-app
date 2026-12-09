import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/text';
import { PrimaryButton } from '@/components/ui/actions';
import { Palette, Spacing } from '@/theme';
import { ScreenFrame } from './screen';

export function ServiceUnavailableScreen({ onDismiss }: { onDismiss: () => void }) {
  return (
    <ScreenFrame style={styles.overlay}>
      <View style={styles.content}>
        <AppText variant="heading" accessibilityRole="header">Service unavailable</AppText>
        <AppText color={Palette.muted} style={styles.message}>
          We couldn&apos;t complete your request. Please try again later.
        </AppText>
        <PrimaryButton title="Back to app" onPress={onDismiss} />
      </View>
    </ScreenFrame>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    elevation: 10,
    zIndex: 10,
  },
  content: {
    flex: 1,
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    justifyContent: 'center',
    paddingHorizontal: Spacing.four,
    gap: Spacing.three,
  },
  message: {
    textAlign: 'center',
  },
});
