/* AdMob afişi. Yalnız ücretsiz sürümde ve yalnız liste ekranlarında gösterilir; sporcu,
   rapor ve çekim ekranlarında reklam yoktur. Sporcuların çoğu çocuk olduğu için istekler
   çocuklara yönelik ve kişiselleştirilmemiş olarak işaretlenir (G içerik sınırı). */
import { useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Platform, Pressable, Text, View } from 'react-native';
import mobileAds, { BannerAd, BannerAdSize, MaxAdContentRating, TestIds } from 'react-native-google-mobile-ads';

import { C } from '../lib/theme';
import { usePlan } from '../lib/plan';

const UNIT = (Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_ADMOB_IOS_BANNER : process.env.EXPO_PUBLIC_ADMOB_ANDROID_BANNER)
  || TestIds.BANNER; // gerçek birim tanımlanmadıysa Google'ın test reklamı

let init: Promise<unknown> | null = null;
function initAds() {
  init ??= mobileAds()
    .setRequestConfiguration({
      maxAdContentRating: MaxAdContentRating.G,
      tagForChildDirectedTreatment: true,
      tagForUnderAgeOfConsent: true,
    })
    .then(() => mobileAds().initialize())
    .catch(() => null);
  return init;
}

export function AdBanner() {
  const { showAds } = usePlan();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    if (showAds) initAds().then(() => setReady(true));
  }, [showAds]);
  if (!showAds || !ready || failed) return null;
  return (
    <View style={{ gap: 4, alignItems: 'center' }}>
      <BannerAd unitId={UNIT} size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        requestOptions={{ requestNonPersonalizedAdsOnly: true }}
        onAdFailedToLoad={() => setFailed(true)} />
      <Pressable onPress={() => router.push('/pro')} style={{ alignSelf: 'flex-end' }}>
        <Text style={{ color: C.muted, fontSize: 11.5 }}>Reklamları kaldır · <Text style={{ color: C.purpleSoft, fontWeight: '800' }}>Pro</Text></Text>
      </Pressable>
    </View>
  );
}
