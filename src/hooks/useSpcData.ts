import { useEffect } from 'react';
import { fetchSpcDay1Outlook } from '../lib/spcOutlook';
import { pollWeatherFeed } from '../lib/weatherFeed';
import { useSpcStore } from '../store/spcStore';

export function useSpcData() {
  useEffect(() => {
    const { setOutlook, markOutlookFailed } = useSpcStore.getState();
    return pollWeatherFeed(30 * 60_000, fetchSpcDay1Outlook, setOutlook, markOutlookFailed);
  }, []);
}
