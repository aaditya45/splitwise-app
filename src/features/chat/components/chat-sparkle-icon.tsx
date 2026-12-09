import { useEffect, useState } from 'react';
import { Animated, View } from 'react-native';

import { AppIcon } from '@/components/ui';
import { Palette } from '@/theme';

export function ChatSparkleIcon({ size = 36 }: { size?: number }) {
  const [pulse] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const animation = Animated.loop(Animated.sequence([
      Animated.timing(pulse, { toValue: 1, duration: 900, useNativeDriver: true }),
      Animated.timing(pulse, { toValue: 0, duration: 900, useNativeDriver: true }),
    ]));
    animation.start();
    return () => animation.stop();
  }, [pulse]);

  const scale = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.94, 1.06] });
  const opacity = pulse.interpolate({ inputRange: [0, 1], outputRange: [0.76, 1] });
  const accentSize = size * 0.34;

  return (
    <Animated.View
      accessible={false}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', opacity, transform: [{ scale }] }}
    >
      <AppIcon name="ai" color={Palette.aiPurple} size={size * 0.72} />
      <View style={{ position: 'absolute', top: size * 0.02, right: size * 0.04 }}>
        <AppIcon name="ai" color={Palette.aiPink} size={accentSize} />
      </View>
      <View style={{ position: 'absolute', bottom: size * 0.02, left: size * 0.02 }}>
        <AppIcon name="ai" color={Palette.aiGreen} size={accentSize * 0.82} />
      </View>
    </Animated.View>
  );
}
