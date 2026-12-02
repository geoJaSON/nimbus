import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { SpcOutlookFeature, LocalStormReport } from '../types';

interface SpcState {
  outlookFeatures: SpcOutlookFeature[];
  outlookFetchedAt: Date | null;
  outlookFailed: boolean;
  markOutlookFailed: () => void;
  showOutlook: boolean;

  lsrs: LocalStormReport[];
  lsrFetchedAt: Date | null;
  lsrFailed: boolean;
  markLsrsFailed: () => void;
  selectedLsrId: string | null;
  showLsrs: boolean;

  setOutlook: (features: SpcOutlookFeature[], at: Date) => void;
  setLsrs: (lsrs: LocalStormReport[], at: Date) => void;
  clearLsrs: () => void;
  selectLsr: (id: string | null) => void;
  toggleOutlook: () => void;
  toggleLsrs: () => void;
}

export const useSpcStore = create<SpcState>()(
  persist(
    (set) => ({
      outlookFeatures: [],
      outlookFetchedAt: null,
      outlookFailed: false,
      markOutlookFailed: () => set({ outlookFailed: true }),
      showOutlook: true,

      lsrs: [],
      lsrFetchedAt: null,
      lsrFailed: false,
      markLsrsFailed: () => set({ lsrFailed: true }),
      selectedLsrId: null,
      showLsrs: true,

      setOutlook: (features, at) => set({ outlookFeatures: features, outlookFetchedAt: at, outlookFailed: false }),
      setLsrs: (lsrs, at) => set({ lsrs, lsrFetchedAt: at, lsrFailed: false }),
      clearLsrs: () => set({ lsrs: [], lsrFetchedAt: null, lsrFailed: false, selectedLsrId: null }),
      selectLsr: (id) => set({ selectedLsrId: id }),
      toggleOutlook: () => set((s) => ({ showOutlook: !s.showOutlook })),
      toggleLsrs: () => set((s) => ({ showLsrs: !s.showLsrs })),
    }),
    {
      name: 'nimbus-spc',
      partialize: (s) => ({ showOutlook: s.showOutlook, showLsrs: s.showLsrs }),
    }
  )
);
