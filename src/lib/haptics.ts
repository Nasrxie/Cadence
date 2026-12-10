import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';

export async function triggerPulseHaptic(mode: 'send' | 'receive'): Promise<void> {
  if (Capacitor.isNativePlatform()) {
    try {
      if (mode === 'send') {
        await Haptics.impact({ style: ImpactStyle.Light });
      } else {
        await Haptics.notification({ type: NotificationType.Success });
        window.setTimeout(() => {
          Haptics.impact({ style: ImpactStyle.Light }).catch(() => {});
        }, 90);
      }
      return;
    } catch {
      // Fall through to web vibration API
    }
  }

  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(mode === 'send' ? 14 : [22, 48, 26]);
    }
  } catch {
    // Ignore vibration permission blocks
  }
}
