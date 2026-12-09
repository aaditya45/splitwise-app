import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { View } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ServiceUnavailableScreen } from '@/components/ui/service-unavailable-screen';
import { Palette } from '@/theme';
import { AppProvider, useApp } from '@/providers/app-provider';
import { useGlobalErrorStore } from '@/stores/global-error-store';

export default function RootLayout() {
  const { loading, session } = useApp();
  const serviceUnavailable = useGlobalErrorStore((state) => state.serviceUnavailable);
  const clearServiceUnavailable = useGlobalErrorStore((state) => state.clearServiceUnavailable);

  return (
    <SafeAreaProvider>
      <AppProvider>
        <StatusBar style="dark" />
        <View style={{ flex: 1 }}>
          <Stack screenOptions={{ headerShown: false, contentStyle: { backgroundColor: Palette.surface } }}>
            <Stack.Screen name="index" />
            <Stack.Protected guard={!loading && Boolean(session)}>
              <Stack.Screen name="groups" />
              <Stack.Screen name="account" />
              <Stack.Screen name="settlements" />
              <Stack.Screen name="group/[groupId]" />
              <Stack.Screen name="ai-chat" options={{ presentation: 'modal' }} />
              <Stack.Screen name="new-group" options={{ presentation: 'modal' }} />
              <Stack.Screen name="add-member" options={{ presentation: 'modal' }} />
              <Stack.Screen name="new-expense" options={{ presentation: 'modal' }} />
              <Stack.Screen name="expense/[expenseId]" options={{ presentation: 'modal' }} />
            </Stack.Protected>
          </Stack>
          {serviceUnavailable ? (
            <ServiceUnavailableScreen onDismiss={clearServiceUnavailable} />
          ) : null}
        </View>
      </AppProvider>
    </SafeAreaProvider>
  );
}
