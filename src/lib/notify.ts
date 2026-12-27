export function notify(text: string) {
  try { if ("Notification" in window && Notification.permission === "granted") new Notification("Wristside", { body: text }); } catch {}
}
