import { create } from 'zustand';

interface GlobalErrorState {
  serviceUnavailable: boolean;
  showServiceUnavailable: () => void;
  clearServiceUnavailable: () => void;
}

export const useGlobalErrorStore = create<GlobalErrorState>((set) => ({
  serviceUnavailable: false,
  showServiceUnavailable: () => set({ serviceUnavailable: true }),
  clearServiceUnavailable: () => set({ serviceUnavailable: false }),
}));
