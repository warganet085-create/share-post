
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.14.1/firebase-messaging-compat.js');

firebase.initializeApp({
  apiKey: "AIzaSyDlA_U2DYxxaMPMD-NdBcMUGIF8IWV1lpE",
  authDomain: "sae-media-518618-8a513.firebaseapp.com",
  projectId: "sae-media-518618-8a513",
  storageBucket: "sae-media-518618-8a513.firebasestorage.app",
  messagingSenderId: "150076839223",
  appId: "1:150076839223:web:e6c24fe0aefdc133f6b6b2"
});

const messaging = firebase.messaging();

messaging.onBackgroundMessage((payload) => {
  // Firebase sudah menampilkan notification payload secara otomatis.
  // Jangan tampilkan notifikasi kedua.
  if (payload.notification) {
    return;
  }

  // Untuk pesan data-only, tampilkan secara manual.
  const title = payload.data?.title || "SAE MEDIA";

  const options = {
    body: payload.data?.body || "Ada notifikasi baru.",
    icon: "/sae-logo-bulat1.png",
    badge: "/sae-logo-bulat1.png",
    data: {
      url: payload.data?.url || "/index.html"
    }
  };

  self.registration.showNotification(title, options);
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();

  const targetUrl = new URL(
    event.notification.data?.url || "/index.html",
    self.location.origin
  ).href;

  event.waitUntil(
    clients.matchAll({
      type: "window",
      includeUncontrolled: true
    }).then((windowClients) => {
      for (const client of windowClients) {
        if (
          client.url.startsWith(self.location.origin) &&
          "focus" in client
        ) {
          return client.navigate(targetUrl).then(() => client.focus());
        }
      }

      return clients.openWindow(targetUrl);
    })
  );
});
