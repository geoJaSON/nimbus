import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { MpingReport } from '../types';

interface MpingState {
  enabled: boolean;
  failed: boolean;
  reports: MpingReport[];
  fetchedAt: Date | null;
  showReports: boolean;

  setEnabled: (enabled: boolean) => void;
  markFailed: () => void;
  setReports: (reports: MpingReport[], at: Date) => void;
  clearReports: () => void;
  toggleReports: () => void;
}

export const useMpingStore = create<MpingState>()(
  persist(
    (set) => ({
      enabled: false,
      failed: false,
      reports: [],
      fetchedAt: null,
      showReports: true,

      setEnabled: (enabled) => set({ enabled }),
      markFailed: () => set({ failed: true }),
      setReports: (reports, at) => set({ reports, fetchedAt: at, failed: false }),
      clearReports: () => set({ reports: [], fetchedAt: null, failed: false }),
      toggleReports: () => set((s) => ({ showReports: !s.showReports })),
    }),
    {
      name: 'nimbus-mping',
      partialize: (s) => ({ showReports: s.showReports }),
    }
  )
);
