import { create } from 'zustand';

export interface InspectPoint {
  lat: number;
  lon: number;
}

interface PointInspectorState {
  open: boolean;
  point: InspectPoint | null;
  toggle: () => void;
  close: () => void;
  inspect: (point: InspectPoint) => void;
}

export const usePointInspectorStore = create<PointInspectorState>((set) => ({
  open: false,
  point: null,
  toggle: () => set((state) => ({ open: !state.open, point: null })),
  close: () => set({ open: false, point: null }),
  inspect: ({ lat, lon }) => {
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lat) > 90) return;
    // MapLibre may deliver longitudes outside ±180° on a wrapped world copy.
    const longitude = Math.abs(lon) <= 180 ? lon : ((lon % 360 + 540) % 360) - 180;
    set({ open: true, point: { lat, lon: longitude } });
  },
}));
