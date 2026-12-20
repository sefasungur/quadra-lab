/* Sunucudan bir dosyayı (ör. Excel şablonu) indirip paylaşma menüsünü açar. */
import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import { Platform } from 'react-native';

export async function downloadAndShare(url: string, headers: Record<string, string>, filename: string, mimeType: string) {
  if (Platform.OS === 'web') {
    const href = url.startsWith('data:') ? url : URL.createObjectURL(await (await fetch(url, { headers })).blob());
    const a = document.createElement('a');
    a.href = href;
    a.download = url.startsWith('data:') ? filename.replace(/\.xlsx$/, '.csv') : filename;
    a.click();
    return;
  }
  const file = await File.downloadFileAsync(url, new File(Paths.cache, filename), { headers, idempotent: true });
  if (await Sharing.isAvailableAsync()) await Sharing.shareAsync(file.uri, { mimeType, dialogTitle: filename });
}
