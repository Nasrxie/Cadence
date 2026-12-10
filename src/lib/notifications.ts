import { Capacitor } from '@capacitor/core';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Habit, PeerNudgeKind } from '../types/cadence';

const ONGOING_TIMER_ID = 910001;
const TIMER_COMPLETE_ID = 910002;
const REMINDER_CHANNEL_ID = 'cadence-reminders';
const PULSE_CHANNEL_ID = 'cadence-pulses';
const TIMER_CHANNEL_ID = 'cadence-timer';
const SCHEDULED_HABITS_KEY = 'cadence_scheduled_habit_notifs_v1';

let channelsReady = false;
const webReminderTimers = new Map<string, number>();

function hashHabitNotifId(habitId: string): number {
  let hash = 0;
  for (let i = 0; i < habitId.length; i++) {
    hash = (hash * 31 + habitId.charCodeAt(i)) | 0;
  }
  const positive = Math.abs(hash) % 800000;
  return 10000 + positive;
}

async function ensureAndroidChannels(): Promise<void> {
  if (!Capacitor.isNativePlatform() || channelsReady) return;
  try {
    await LocalNotifications.createChannel({
      id: REMINDER_CHANNEL_ID,
      name: 'Ritual Reminders',
      description: 'Daily quiet reminders for your scheduled rituals',
      importance: 4,
      visibility: 1,
      vibration: true,
    });
    await LocalNotifications.createChannel({
      id: PULSE_CHANNEL_ID,
      name: 'Partner Pulses',
      description: 'Quiet nudges and celebrations from accountability partners',
      importance: 4,
      visibility: 1,
      vibration: true,
    });
    await LocalNotifications.createChannel({
      id: TIMER_CHANNEL_ID,
      name: 'Ongoing Ritual Timer',
      description: 'Active focus block status and completion alerts',
      importance: 3,
      visibility: 1,
      vibration: false,
    });
    channelsReady = true;
  } catch {
    // Ignore channel errors on unsupported versions
  }
}

export async function getNotificationPermission(): Promise<'granted' | 'denied' | 'prompt'> {
  if (Capacitor.isNativePlatform()) {
    try {
      const res = await LocalNotifications.checkPermissions();
      if (res.display === 'granted') return 'granted';
      if (res.display === 'denied') return 'denied';
      return 'prompt';
    } catch {
      return 'prompt';
    }
  }
  if (typeof Notification === 'undefined') return 'denied';
  if (Notification.permission === 'granted') return 'granted';
  if (Notification.permission === 'denied') return 'denied';
  return 'prompt';
}

export async function requestNotificationPermission(): Promise<boolean> {
  if (Capacitor.isNativePlatform()) {
    try {
      await ensureAndroidChannels();
      const current = await LocalNotifications.checkPermissions();
      if (current.display === 'granted') return true;
      const req = await LocalNotifications.requestPermissions();
      return req.display === 'granted';
    } catch {
      return false;
    }
  }
  if (typeof Notification === 'undefined') return false;
  if (Notification.permission === 'granted') return true;
  try {
    const res = await Notification.requestPermission();
    return res === 'granted';
  } catch {
    return false;
  }
}

export async function syncHabitReminders(habits: Habit[]): Promise<void> {
  const activeWithReminders = habits.filter(
    (h) => !h.archived && h.reminderTime && /^\d{2}:\d{2}$/.test(h.reminderTime)
  );

  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await getNotificationPermission();
      if (perm !== 'granted') return;
      await ensureAndroidChannels();

      let prevIds: number[] = [];
      try {
        const raw = window.localStorage?.getItem(SCHEDULED_HABITS_KEY);
        if (raw) prevIds = JSON.parse(raw) as number[];
      } catch {
        prevIds = [];
      }

      if (prevIds.length > 0) {
        await LocalNotifications.cancel({
          notifications: prevIds.map((id) => ({ id })),
        }).catch(() => {});
      }

      if (activeWithReminders.length === 0) {
        window.localStorage?.setItem(SCHEDULED_HABITS_KEY, '[]');
        return;
      }

      const toSchedule = activeWithReminders.map((h) => {
        const [hourStr, minStr] = (h.reminderTime || '08:00').split(':');
        const hour = Math.max(0, Math.min(23, Number(hourStr) || 8));
        const minute = Math.max(0, Math.min(59, Number(minStr) || 0));
        const id = hashHabitNotifId(h.id);
        return {
          id,
          title: h.name,
          body: h.cue ? `${h.cue}` : `Time for your ${h.window.toLowerCase()} ritual.`,
          channelId: REMINDER_CHANNEL_ID,
          schedule: {
            on: { hour, minute },
            repeats: true,
            allowWhileIdle: true,
          },
          extra: { habitId: h.id, kind: 'reminder' },
        };
      });

      await LocalNotifications.schedule({ notifications: toSchedule });
      window.localStorage?.setItem(
        SCHEDULED_HABITS_KEY,
        JSON.stringify(toSchedule.map((n) => n.id))
      );
    } catch {
      // Ignore scheduling errors
    }
    return;
  }

  // Web in-session reminder timers
  for (const t of webReminderTimers.values()) {
    window.clearTimeout(t);
  }
  webReminderTimers.clear();

  if (typeof Notification === 'undefined' || Notification.permission !== 'granted') return;

  const now = new Date();
  for (const h of activeWithReminders) {
    const [hourStr, minStr] = (h.reminderTime || '08:00').split(':');
    const target = new Date();
    target.setHours(Number(hourStr) || 8, Number(minStr) || 0, 0, 0);
    if (target.getTime() <= now.getTime()) {
      target.setDate(target.getDate() + 1);
    }
    const delayMs = target.getTime() - now.getTime();
    if (delayMs > 0 && delayMs < 24 * 60 * 60 * 1000) {
      const timerId = window.setTimeout(() => {
        try {
          new Notification(h.name, {
            body: h.cue || `Time for your ${h.window.toLowerCase()} ritual.`,
            icon: '/icon-192.png',
          });
        } catch {
          // Ignore web notification errors
        }
      }, delayMs);
      webReminderTimers.set(h.id, timerId);
    }
  }
}

export async function notifyOngoingRitualStart(
  habitName: string,
  endsAtMs: number
): Promise<void> {
  const mins = Math.max(1, Math.round((endsAtMs - Date.now()) / 60000));

  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await getNotificationPermission();
      if (perm !== 'granted') return;
      await ensureAndroidChannels();

      await LocalNotifications.cancel({
        notifications: [{ id: ONGOING_TIMER_ID }, { id: TIMER_COMPLETE_ID }],
      }).catch(() => {});

      await LocalNotifications.schedule({
        notifications: [
          {
            id: ONGOING_TIMER_ID,
            title: `In flow · ${habitName}`,
            body: `${mins}m focus block running`,
            channelId: TIMER_CHANNEL_ID,
            ongoing: true,
            autoCancel: false,
            schedule: { at: new Date(Date.now() + 100) },
          },
          {
            id: TIMER_COMPLETE_ID,
            title: `${habitName} complete`,
            body: 'Your focus block is settled and momentum is saved.',
            channelId: REMINDER_CHANNEL_ID,
            schedule: {
              at: new Date(Math.max(Date.now() + 1000, endsAtMs)),
              allowWhileIdle: true,
            },
          },
        ],
      });
    } catch {
      // Ignore notification errors
    }
  }
}

export async function notifyOngoingRitualPaused(
  habitName: string,
  remainingSec: number
): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const perm = await getNotificationPermission();
    if (perm !== 'granted') return;
    await ensureAndroidChannels();

    const mins = Math.max(1, Math.ceil(remainingSec / 60));
    await LocalNotifications.cancel({
      notifications: [{ id: ONGOING_TIMER_ID }, { id: TIMER_COMPLETE_ID }],
    }).catch(() => {});

    await LocalNotifications.schedule({
      notifications: [
        {
          id: ONGOING_TIMER_ID,
          title: `Paused · ${habitName}`,
          body: `${mins}m remaining`,
          channelId: TIMER_CHANNEL_ID,
          ongoing: false,
          autoCancel: true,
          schedule: { at: new Date(Date.now() + 100) },
        },
      ],
    });
  } catch {
    // Ignore
  }
}

export async function clearOngoingRitualNotification(): Promise<void> {
  if (!Capacitor.isNativePlatform()) return;
  try {
    await LocalNotifications.cancel({
      notifications: [{ id: ONGOING_TIMER_ID }, { id: TIMER_COMPLETE_ID }],
    });
  } catch {
    // Ignore
  }
}

export async function notifyIncomingPulse(
  senderName: string,
  kind: PeerNudgeKind,
  note?: string
): Promise<void> {
  const title =
    kind === 'celebrate'
      ? `${senderName} celebrated your momentum`
      : `${senderName} sent a quiet pulse`;
  const body = note?.trim() ? `“${note.trim()}”` : 'Silent accountability check-in';

  if (Capacitor.isNativePlatform()) {
    try {
      const perm = await getNotificationPermission();
      if (perm !== 'granted') return;
      await ensureAndroidChannels();

      const id = 500000 + Math.floor(Math.random() * 300000);
      await LocalNotifications.schedule({
        notifications: [
          {
            id,
            title,
            body,
            channelId: PULSE_CHANNEL_ID,
            schedule: { at: new Date(Date.now() + 80), allowWhileIdle: true },
          },
        ],
      });
    } catch {
      // Ignore
    }
    return;
  }

  if (
    typeof document !== 'undefined' &&
    document.visibilityState !== 'visible' &&
    typeof Notification !== 'undefined' &&
    Notification.permission === 'granted'
  ) {
    try {
      new Notification(title, { body, icon: '/icon-192.png' });
    } catch {
      // Ignore
    }
  }
}
