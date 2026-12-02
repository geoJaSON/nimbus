import { create } from 'zustand';
import type { WeatherAlert } from '../types';

interface AlertState {
  alerts: WeatherAlert[];
  selectedAlertId: string | null;
  lastFetched: Date | null;
  unavailable: boolean;

  setAlerts: (alerts: WeatherAlert[], fetchedAt: Date) => void;
  selectAlert: (id: string | null) => void;
  expireAlerts: () => void;
  markUnavailable: () => void;
}

function activeAlerts(alerts: WeatherAlert[]) {
  const now = Date.now();
  return alerts.filter((alert) => alert.expires.getTime() > now);
}

export const useAlertStore = create<AlertState>((set) => ({
  alerts: [],
  selectedAlertId: null,
  lastFetched: null,
  unavailable: false,

  setAlerts: (alerts, fetchedAt) => set({ alerts: activeAlerts(alerts), lastFetched: fetchedAt, unavailable: false }),
  selectAlert: (id) => set({ selectedAlertId: id }),
  expireAlerts: () => set((state) => {
    const alerts = activeAlerts(state.alerts);
    return alerts.length === state.alerts.length ? state : { alerts };
  }),
  markUnavailable: () => set({ unavailable: true }),
}));
