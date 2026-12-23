// client/public/sw-push.js
// Custom Service Worker handlers for Web Push Notifications & Clicks

const resolveSameSiteUrl = (rawUrl) => {
    const origin = self.location.origin;
    if (rawUrl === undefined || rawUrl === null) {
        return new URL('/', origin);
    }
    if (typeof rawUrl !== 'string') {
        return null;
    }
    const trimmed = rawUrl.trim();
    if (!trimmed) {
        return new URL('/', origin);
    }
    try {
        const parsed = new URL(trimmed, origin);
        if (parsed.origin === origin && (parsed.protocol === 'http:' || parsed.protocol === 'https:')) {
            return parsed;
        }
    } catch {
        return null;
    }
    return null;
};

self.addEventListener('push', (event) => {
    let payload = {
        title: 'Mason Badminton Connect',
        body: 'You have a new update.',
        url: '/'
    };

    if (event.data) {
        try {
            const parsed = event.data.json();
            payload = { ...payload, ...parsed };
        } catch {
            payload.body = event.data.text() || payload.body;
        }
    }

    const title = payload.title || 'Mason Badminton Connect';
    const options = {
        body: payload.body,
        icon: payload.icon || '/favicon.svg',
        badge: payload.badge || '/favicon.svg',
        data: {
            url: payload.url ?? '/'
        },
        vibrate: [100, 50, 100]
    };

    if (typeof payload.tag === 'string' && payload.tag.trim()) {
        options.tag = payload.tag.trim();
        options.renotify = true;
    }

    event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
    event.notification.close();
    const target = resolveSameSiteUrl(event.notification.data?.url);
    if (!target) {
        return;
    }

    const origin = self.location.origin;

    event.waitUntil((async () => {
        const windowClients = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
        const sameOriginClients = windowClients.filter((client) => {
            try {
                return new URL(client.url, origin).origin === origin;
            } catch {
                return false;
            }
        });

        // If an open tab is already at the exact address, focus it without reloading.
        for (const client of sameOriginClients) {
            if (new URL(client.url, origin).href === target.href && typeof client.focus === 'function') {
                return client.focus();
            }
        }

        // Otherwise move an open tab to the target address when navigate() is available and works.
        for (const client of sameOriginClients) {
            if (typeof client.navigate === 'function') {
                try {
                    const navigated = await client.navigate(target.href);
                    if (navigated === null) continue;
                    const toFocus = navigated || client;
                    if (typeof toFocus.focus === 'function') {
                        return await toFocus.focus();
                    }
                    return toFocus;
                } catch {
                    // Fall through to try another tab or openWindow
                }
            }
        }

        // Open a new window when no tab is open or navigate() is unavailable/failed.
        if (typeof self.clients.openWindow === 'function') {
            return self.clients.openWindow(target.href);
        }
    })());
});
