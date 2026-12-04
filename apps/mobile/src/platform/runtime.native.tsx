import { AnchoredBanner, useAppBootstrap } from "@seorilabs/app-mobile-kit";
import type { KeyValueStoragePort } from "@seorilabs/product-core";

export { detectDeviceLocale } from "@seorilabs/app-mobile-kit";

const BANNER_ONLY = { maxAppOpenPerDay: 0, minActionsBeforeInterstitial: Number.MAX_SAFE_INTEGER };
const BANNER_ID = process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER_ID;

export function useRuntime(onHydrate: (storage: KeyValueStoragePort) => Promise<void>) {
  return useAppBootstrap({ appSlug: "limitpack", adPolicy: BANNER_ONLY, onHydrate });
}

export function HomeBanner({ allowed }: { allowed: boolean }) {
  return <AnchoredBanner canRequestAds={allowed} unitId={BANNER_ID} backgroundColor="#f4f3ed" />;
}
