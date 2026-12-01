export interface StoreSettings {
  storeName: string;
  storeBadge: string;
  adminPin: string;
  agentPin: string;
}

export const DEFAULT_STORE_SETTINGS: StoreSettings = {
  storeName: 'Namdistribution group',
  storeBadge: 'NDGROUP',
  adminPin: '7230',
  agentPin: '1234',
};

export function getStoreSettings(): StoreSettings {
  try {
    const saved = localStorage.getItem('app_store_settings');
    if (saved) {
      const parsed = JSON.parse(saved);
      const merged = { ...DEFAULT_STORE_SETTINGS, ...parsed };
      const legacyName = String.fromCharCode(111, 115, 105, 121, 111);
      let migrated = false;
      const currentName = (merged.storeName || '').trim();
      const currentBadge = (merged.storeBadge || '').trim();
      if (
        currentName.toLowerCase().includes(legacyName) ||
        currentName.toUpperCase() === 'SMART MARKET' ||
        currentName === ''
      ) {
        merged.storeName = DEFAULT_STORE_SETTINGS.storeName;
        migrated = true;
      }
      if (
        currentBadge.toUpperCase() === 'MINI' ||
        currentBadge.toUpperCase() === 'GO' ||
        currentBadge === ''
      ) {
        merged.storeBadge = DEFAULT_STORE_SETTINGS.storeBadge;
        migrated = true;
      }
      if (migrated) {
        localStorage.setItem('app_store_settings', JSON.stringify(merged));
      }
      return merged;
    }
  } catch (e) {
    console.error('Failed to load store settings', e);
  }
  return DEFAULT_STORE_SETTINGS;
}

type SettingsChangeListener = () => void;
const listeners: SettingsChangeListener[] = [];

export function subscribeStoreSettings(listener: SettingsChangeListener) {
  listeners.push(listener);
  return () => {
    const index = listeners.indexOf(listener);
    if (index >= 0) listeners.splice(index, 1);
  };
}

export function saveStoreSettings(settings: Partial<StoreSettings>): StoreSettings {
  const current = getStoreSettings();
  const updated = { ...current, ...settings };
  const legacyName = String.fromCharCode(111, 115, 105, 121, 111);
  if ((updated.storeName || '').toLowerCase().includes(legacyName)) {
    updated.storeName = DEFAULT_STORE_SETTINGS.storeName;
  }
  localStorage.setItem('app_store_settings', JSON.stringify(updated));

  listeners.forEach((fn) => {
    try {
      fn();
    } catch (err) {
      console.error('Error in store settings listener:', err);
    }
  });

  if (typeof document !== 'undefined' && typeof window !== 'undefined') {
    try {
      const evt = document.createEvent('Event');
      evt.initEvent('store_settings_updated', true, true);
      window.dispatchEvent(evt);
    } catch {
      // Ignore if iframe/sandbox blocks dispatchEvent
    }
  }

  return updated;
}
