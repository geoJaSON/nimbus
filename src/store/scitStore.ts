import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import type { StormCell } from '../types';

interface ScitState {
  cells: StormCell[];           // cells for current station (already filtered)
  fetchedAt: Date | null;
  failed: boolean;
  markFailed: () => void;
  selectedCellId: string | null;
  showCells: boolean;
  showMotion: boolean;

  setCells: (cells: StormCell[], at: Date) => void;
  clearCells: () => void;
  selectCell: (id: string | null) => void;
  toggleCells: () => void;
  toggleMotion: () => void;
}

export const useScitStore = create<ScitState>()(
  persist(
    (set) => ({
      cells: [],
      fetchedAt: null,
      failed: false,
      markFailed: () => set({ failed: true }),
      selectedCellId: null,
      showCells: true,
      showMotion: true,

      setCells: (cells, at) => set({ cells, fetchedAt: at, failed: false }),
      clearCells: () => set({ cells: [], fetchedAt: null, failed: false, selectedCellId: null }),
      selectCell: (id) => set({ selectedCellId: id }),
      toggleCells: () => set((s) => ({ showCells: !s.showCells })),
      toggleMotion: () => set((s) => ({ showMotion: !s.showMotion })),
    }),
    {
      name: 'nimbus-scit',
      partialize: (s) => ({ showCells: s.showCells, showMotion: s.showMotion }),
    }
  )
);
