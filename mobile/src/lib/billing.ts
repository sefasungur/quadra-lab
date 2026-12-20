/* Web ve demo: mağaza yok. Pro ekranı fiyatları örnek olarak gösterir; demo modunda
   satın alma planı yerel olarak Pro'ya çevirir. */
export interface ProPackage { id: string; title: string; price: string; period: 'monthly' | 'annual' }

export const billingAvailable = false;

export async function getProPackages(_orgId: string): Promise<ProPackage[] | null> {
  return null;
}

export async function buyPro(_orgId: string, _pkgId: string): Promise<boolean> {
  return false;
}

export async function restorePro(_orgId: string): Promise<boolean> {
  return false;
}
