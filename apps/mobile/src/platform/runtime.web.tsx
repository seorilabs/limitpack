import { useEffect, useRef, useState } from "react";
import { resolveSupportedLocale, type KeyValueStoragePort } from "@seorilabs/product-core";

const PREFIX = "limitpack:";

const storage: KeyValueStoragePort = {
  async getString(key) { return localStorage.getItem(PREFIX + key); },
  async setString(key, value) { localStorage.setItem(PREFIX + key, value); },
  async deleteKey(key) { localStorage.removeItem(PREFIX + key); },
  async clearAll() {
    for (const key of Object.keys(localStorage)) {
      if (key.startsWith(PREFIX)) localStorage.removeItem(key);
    }
  },
};

export function detectDeviceLocale() {
  return resolveSupportedLocale(new URLSearchParams(location.search).get("lang") ?? navigator.language);
}

export function useRuntime(onHydrate: (storage: KeyValueStoragePort) => Promise<void>) {
  const hydrate = useRef(onHydrate);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void hydrate.current(storage).finally(() => setReady(true));
  }, []);
  return {
    ready,
    storage,
    consent: { canRequestAds: false, isPrivacyOptionsRequired: false },
    async openPrivacyOptions() {},
  };
}

export function HomeBanner(_props: { allowed: boolean }) {
  return null;
}
