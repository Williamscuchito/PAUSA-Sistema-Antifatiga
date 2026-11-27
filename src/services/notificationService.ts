export type BrowserNotificationPermission = 'granted' | 'denied' | 'default' | 'unsupported';

/**
 * Handles gentle Web Audio chime synthesis and explicit-consent Browser Notifications.
 * Never requests permissions automatically without direct user action.
 */
export const notificationService = {
  getBrowserPermission(): BrowserNotificationPermission {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    return window.Notification.permission;
  },

  async requestBrowserPermission(): Promise<BrowserNotificationPermission> {
    if (typeof window === 'undefined' || !('Notification' in window)) {
      return 'unsupported';
    }
    try {
      const result = await window.Notification.requestPermission();
      return result;
    } catch {
      return 'denied';
    }
  },

  sendBrowserNotification(title: string, body: string): void {
    if (typeof window === 'undefined' || !('Notification' in window)) return;
    if (window.Notification.permission !== 'granted') return;
    try {
      new window.Notification(title, {
        body,
        silent: false,
      });
    } catch {
      // Ignore notification errors in restricted iframes
    }
  },

  playGentleChime(variant: 'soft' | 'alert' = 'soft'): void {
    try {
      if (typeof window === 'undefined') return;
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;

      const ctx = new AudioCtx();
      const now = ctx.currentTime;

      const freqs = variant === 'alert' ? [523.25, 659.25] : [440, 554.37];
      freqs.forEach((freq, idx) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + idx * 0.14);

        gain.gain.setValueAtTime(0.001, now + idx * 0.14);
        gain.gain.exponentialRampToValueAtTime(0.08, now + idx * 0.14 + 0.03);
        gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.14 + 0.35);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + idx * 0.14);
        osc.stop(now + idx * 0.14 + 0.38);
      });

      window.setTimeout(() => {
        ctx.close().catch(() => {});
      }, 900);
    } catch {
      // AudioContext might be blocked until user interaction
    }
  },
};
