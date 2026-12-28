// Stores the app on this device, so it also opens without a connection. See sw.js. Calls onUpdate
// when a new version is stored and loading the page again would show it.
export async function keepOffline(onUpdate: () => void): Promise<void> {
  // The development server has no service worker, and browsers only allow one over HTTPS.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  // A new version takes over as soon as all its files are stored. This does not happen on the first
  // visit, because the page is not using a service worker then.
  navigator.serviceWorker.addEventListener('controllerchange', onUpdate);
  try {
    const registration = await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
    // The browser looks for a new version when the page loads. An installed app can stay open for
    // days, so this also looks whenever you come back to it.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) return;
      registration.update().catch(() => {
        // There is no connection. It tries again next time.
      });
    });
    // This asks the browser not to clear the app and the settings when space runs low.
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch (e) {
    // The app works without this, as long as there is a connection.
    console.warn('The app could not be stored for offline use.', e);
  }
}
