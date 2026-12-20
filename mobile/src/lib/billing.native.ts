/* Pro aboneliği: Google Play ve App Store satın alımları RevenueCat üzerinden.
   Abonelik kulübe aittir: RevenueCat kullanıcı kimliği kulüp kimliğidir. Satın alma sonrası
   RevenueCat sunucumuzun web kancasını çağırır (POST /v1/billing/revenuecat) ve plan sunucuda
   güncellenir; uygulama yalnız sunucudaki planı esas alır. */
import { Platform } from 'react-native';
import Purchases, { PACKAGE_TYPE, PurchasesPackage } from 'react-native-purchases';

export interface ProPackage { id: string; title: string; price: string; period: 'monthly' | 'annual' }

const KEY = Platform.OS === 'ios' ? process.env.EXPO_PUBLIC_RC_IOS_KEY : process.env.EXPO_PUBLIC_RC_ANDROID_KEY;
export const billingAvailable = !!KEY;

let configured: string | null = null;
let packages: Record<string, PurchasesPackage> = {};

async function ensure(orgId: string) {
  if (!KEY) return false;
  if (!configured) {
    Purchases.configure({ apiKey: KEY, appUserID: orgId });
    configured = orgId;
  } else if (configured !== orgId) {
    await Purchases.logIn(orgId);
    configured = orgId;
  }
  return true;
}

const ENTITLEMENT = 'pro';
const active = (info: { entitlements: { active: Record<string, unknown> } }) => !!info.entitlements.active[ENTITLEMENT];

export async function getProPackages(orgId: string): Promise<ProPackage[] | null> {
  if (!(await ensure(orgId))) return null;
  const off = await Purchases.getOfferings();
  const list = off.current?.availablePackages ?? [];
  packages = {};
  const out: ProPackage[] = [];
  for (const p of list) {
    const period = p.packageType === PACKAGE_TYPE.ANNUAL ? 'annual' : p.packageType === PACKAGE_TYPE.MONTHLY ? 'monthly' : null;
    if (!period) continue;
    packages[p.identifier] = p;
    out.push({ id: p.identifier, title: p.product.title, price: p.product.priceString, period });
  }
  return out;
}

export async function buyPro(orgId: string, pkgId: string): Promise<boolean> {
  if (!(await ensure(orgId)) || !packages[pkgId]) return false;
  try {
    const { customerInfo } = await Purchases.purchasePackage(packages[pkgId]);
    return active(customerInfo);
  } catch (e: any) {
    if (e?.userCancelled) return false;
    throw e;
  }
}

export async function restorePro(orgId: string): Promise<boolean> {
  if (!(await ensure(orgId))) return false;
  return active(await Purchases.restorePurchases());
}
