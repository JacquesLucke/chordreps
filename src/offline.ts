// Stores the app on this device, so it also opens without a connection. See sw.js.
export async function keepOffline(): Promise<void> {
  // The development server has no service worker, and browsers only allow one over HTTPS.
  if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
  try {
    await navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`);
    // This asks the browser not to clear the app and the favorites when space runs low.
    if (!(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch (e) {
    // The app works without this, as long as there is a connection.
    console.warn('The app could not be stored for offline use.', e);
  }
}
