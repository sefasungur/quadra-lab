import { LinearGradient } from 'expo-linear-gradient';
import { Stack, useRouter } from 'expo-router';
import React, { useEffect, useState } from 'react';
import { Alert, Platform, Pressable, ScrollView, Text, View } from 'react-native';

import { Aura, Glass } from '../components/kit';
import { Icon, IconName } from '../components/Icon';
import { Button } from '../components/ui';
import { useApp } from '../lib/app-state';
import { billingAvailable, buyPro, getProPackages, ProPackage, restorePro } from '../lib/billing';
import { usePlan } from '../lib/plan';
import { C, alpha, glow } from '../lib/theme';

const ROWS: [IconName | 'none', string, string, string][] = [
  ['groups', 'Takım', '1', 'Sınırsız'],
  ['athletes', 'Sporcu', '25', 'Sınırsız'],
  ['tests', 'Testler', 'CMJ', 'Tümü'],
  ['sparkle', 'Yapay zeka raporu', '–', '✓'],
  ['upload', 'Excel ile toplu ekleme', '–', '✓'],
  ['shield', 'FutbolOkulu.org bağlantısı', '–', '✓'],
  ['none', 'Reklam', 'Var', 'Yok'],
];

// Mağaza fiyatı gelene kadar gösterilen örnek paketler (web önizlemesi ve demo).
const SAMPLE: ProPackage[] = [
  { id: 'annual', title: 'Yıllık', price: '₺4.990 / yıl', period: 'annual' },
  { id: 'monthly', title: 'Aylık', price: '₺549 / ay', period: 'monthly' },
];

export default function Pro() {
  const { me, api, demo } = useApp();
  const { plan, isPro, refresh } = usePlan();
  const router = useRouter();
  const [pkgs, setPkgs] = useState<ProPackage[] | null>(null);
  const [pick, setPick] = useState('annual');
  const [busy, setBusy] = useState(false);
  const orgId = me?.organization.id ?? '';
  const admin = me?.role === 'admin';

  useEffect(() => {
    getProPackages(orgId).then((p) => {
      if (p?.length) { setPkgs(p); setPick((p.find((x) => x.period === 'annual') ?? p[0]).id); }
    }).catch(() => {});
  }, [orgId]);
  const list = pkgs ?? SAMPLE;

  const say = (t: string, m: string) => (Platform.OS === 'web' ? console.log(t, m) : Alert.alert(t, m));

  async function waitForServer() {
    // Mağaza onayından sonra web kancası planı birkaç saniyede günceller.
    for (let i = 0; i < 8; i++) {
      const p = await refresh();
      if (p?.plan === 'pro') return true;
      await new Promise((r) => setTimeout(r, 1500));
    }
    return false;
  }

  async function buy() {
    setBusy(true);
    try {
      if (demo && api.demoSetPlan) {
        await api.demoSetPlan('pro');
        await refresh();
        router.back();
        return;
      }
      if (!billingAvailable || !pkgs) { say('Mağaza hazır değil', 'Abonelik bu sürümde henüz açık değil.'); return; }
      if (await buyPro(orgId, pick)) {
        if (!(await waitForServer())) say('Satın alma alındı', 'Pro birkaç dakika içinde etkinleşecek.');
        else router.back();
      }
    } catch (e: any) {
      say('Satın alma tamamlanamadı', e?.message ?? 'Tekrar deneyin.');
    } finally {
      setBusy(false);
    }
  }

  async function restore() {
    setBusy(true);
    try {
      if (await restorePro(orgId)) await waitForServer();
      else say('Abonelik bulunamadı', 'Bu mağaza hesabında etkin bir Pro aboneliği yok.');
    } finally { setBusy(false); }
  }

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <Stack.Screen options={{ title: 'Pro', headerTransparent: true, headerTitle: '', headerStyle: { backgroundColor: alpha(C.bg, 0.7) } }} />
      <Aura />
      <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 92, gap: 12, paddingBottom: 40 }}>
        <View style={{ alignItems: 'center', gap: 6 }}>
          <View style={[{ borderRadius: 22 }, glow(C.purple, 22, 0.45)]}>
            <LinearGradient colors={[C.purple, C.cyan]} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }}
              style={{ width: 60, height: 60, borderRadius: 20, alignItems: 'center', justifyContent: 'center' }}>
              <Icon name="crown" size={30} color="#fff" />
            </LinearGradient>
          </View>
          <Text style={{ color: C.text, fontSize: 24, fontWeight: '900', letterSpacing: -0.4 }}>Quadra Lab Pro</Text>
          <Text style={{ color: C.muted, textAlign: 'center', maxWidth: 300 }}>
            {isPro ? 'Kulübünüz Pro kullanıyor. Tüm testler ve özellikler açık.' : 'Tüm kadro, tüm testler, yapay zeka raporları ve reklamsız kullanım.'}
          </Text>
        </View>

        <Glass style={{ paddingVertical: 6, paddingHorizontal: 12 }}>
          <View style={{ flexDirection: 'row', paddingVertical: 8 }}>
            <Text style={{ flex: 1 }} />
            <Text style={{ width: 70, textAlign: 'center', color: C.muted, fontSize: 12, fontWeight: '800' }}>ÜCRETSİZ</Text>
            <Text style={{ width: 70, textAlign: 'center', color: C.purpleSoft, fontSize: 12, fontWeight: '900' }}>PRO</Text>
          </View>
          {ROWS.map(([icon, label, free, pro]) => (
            <View key={label} style={{ flexDirection: 'row', alignItems: 'center', paddingVertical: 9, borderTopWidth: 1, borderColor: C.lineSoft }}>
              <View style={{ flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {icon !== 'none' ? <Icon name={icon} size={15} color={C.muted} /> : <View style={{ width: 15 }} />}
                <Text style={{ color: C.text, fontSize: 13.5, fontWeight: '600' }}>{label}</Text>
              </View>
              <Text style={{ width: 70, textAlign: 'center', color: C.muted, fontSize: 13 }}>{free}</Text>
              <Text style={{ width: 70, textAlign: 'center', color: C.text, fontSize: 13, fontWeight: '800' }}>{pro}</Text>
            </View>
          ))}
        </Glass>

        {plan && !isPro && (
          <Text style={{ color: C.faint, fontSize: 12, textAlign: 'center' }}>
            Şu an: {plan.usage.teams}/{plan.limits.teams} takım · {plan.usage.athletes}/{plan.limits.athletes} sporcu
          </Text>
        )}

        {!isPro && (
          <>
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {list.map((p) => {
                const on = p.id === pick;
                return (
                  <Pressable key={p.id} onPress={() => setPick(p.id)} accessibilityRole="radio" accessibilityState={{ selected: on }}
                    style={{ flex: 1, padding: 12, borderRadius: 16, borderWidth: on ? 2 : 1, borderColor: on ? C.purpleSoft : C.lineSoft, backgroundColor: C.surface, gap: 2 }}>
                    <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                      <Text style={{ color: C.text, fontWeight: '800' }}>{p.period === 'annual' ? 'Yıllık' : 'Aylık'}</Text>
                      {p.period === 'annual' && <Text style={{ color: C.lime, fontSize: 11, fontWeight: '900' }}>ÖNERİLEN</Text>}
                    </View>
                    <Text style={{ color: C.text, fontSize: 16, fontWeight: '900' }}>{p.price}</Text>
                  </Pressable>
                );
              })}
            </View>
            {admin || demo ? (
              <Button title={demo ? "Pro'yu dene (demo)" : "Pro'ya geç"} onPress={buy} loading={busy} icon={<Icon name="crown" size={18} color={C.limeInk} />} />
            ) : (
              <Text style={{ color: C.muted, textAlign: 'center' }}>Pro'ya geçişi kulüp yöneticisi yapabilir.</Text>
            )}
            {!pkgs && <Text style={{ color: C.faint, fontSize: 11.5, textAlign: 'center' }}>Fiyatlar örnektir; kesin fiyat mağazada gösterilir.</Text>}
            {!demo && <Text onPress={restore} style={{ color: C.muted, textAlign: 'center', fontWeight: '700' }}>Satın alımı geri yükle</Text>}
            <Text style={{ color: C.faint, fontSize: 11, textAlign: 'center', lineHeight: 16 }}>
              Abonelik {Platform.OS === 'ios' ? 'App Store' : 'Google Play'} hesabınızdan ücretlendirilir ve iptal edilmedikçe yenilenir. İptal mağaza ayarlarından yapılır.
            </Text>
          </>
        )}
        {isPro && demo && api.demoSetPlan && (
          <Button title="Ücretsiz sürümü önizle" kind="ghost" onPress={async () => { await api.demoSetPlan!('free'); await refresh(); }} />
        )}
      </ScrollView>
    </View>
  );
}
