import { useEffect, type ReactNode } from 'react';
import { router } from 'expo-router';

import { registerApiResponseErrorHandler } from '@/lib/api-client';
import { useGlobalErrorStore } from '@/stores/global-error-store';
import { useAppStore } from '@/stores/app-store';

export function AppProvider({ children }: { children: ReactNode }) {
  useEffect(() => {
    let handlingForbidden = false;
    const unregisterErrorHandler = registerApiResponseErrorHandler(async (status) => {
      if (status === 403) {
        if (handlingForbidden) return;
        handlingForbidden = true;
        useGlobalErrorStore.getState().clearServiceUnavailable();
        try {
          await useAppStore.getState().logout();
          router.replace('/');
        } finally {
          handlingForbidden = false;
        }
      } else if (status === 404 || status >= 500) {
        useGlobalErrorStore.getState().showServiceUnavailable();
      }
    });
    void useAppStore.getState().hydrate();
    return unregisterErrorHandler;
  }, []);

  return children;
}

export const useApp = useAppStore;
