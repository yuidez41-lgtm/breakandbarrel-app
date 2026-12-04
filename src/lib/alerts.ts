"use client";
/** Phone alerts for staff: sound, vibration and a system notification. Chosen per device. */
const KEY = "bb-alerts";

export const alertsOn = () => typeof localStorage !== "undefined" && localStorage.getItem(KEY) === "1";

export const vibrate = () => {
  try { navigator.vibrate?.([300, 150, 300, 150, 500]); } catch {}
};

export async function enableAlerts(): Promise<boolean> {
  localStorage.setItem(KEY, "1");
  vibrate();
  try {
    await navigator.serviceWorker?.register("/sw.js");
    if (typeof Notification !== "undefined" && Notification.permission === "default") await Notification.requestPermission();
  } catch {}
  return typeof Notification !== "undefined" && Notification.permission === "granted";
}

export const disableAlerts = () => localStorage.removeItem(KEY);

/** Shown only while the app is not on screen; on screen the alert card is already visible. */
export async function notify(title: string, body: string) {
  if (!alertsOn() || !document.hidden || typeof Notification === "undefined" || Notification.permission !== "granted") return;
  const options = { body, icon: "/icon-192.png", tag: title, renotify: true, vibrate: [300, 150, 300] } as NotificationOptions;
  try {
    const reg = await navigator.serviceWorker?.getRegistration();
    if (reg) await reg.showNotification(title, options);
    else new Notification(title, options);
  } catch {}
}
