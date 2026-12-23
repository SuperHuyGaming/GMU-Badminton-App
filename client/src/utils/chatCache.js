// client/src/utils/chatCache.js
// Per-user in-memory + localStorage cache for the Messages inbox and recent threads.
import apiFetch from "./api";
import { CHAT_READ_EVENT, idOf, isChatVisible, isTempMessage } from "./chatState";

export const STORAGE_PREFIX = "chatCache:v1:";
export const MAX_INBOX_ROWS = 50;
export const MAX_THREADS = 15;
export const MAX_MESSAGES_PER_THREAD = 40;
export const PREFETCH_THREAD_COUNT = 5;

const memoryStore = new Map(); // userId -> { inbox: Array|null, threads: Map<partnerId, { messages, hasMore, updatedAt }> }
const knownUserIds = new Set();
const listeners = new Set();
const inflightPrefetch = new Map(); // userId -> Promise
let clearGeneration = 0;

const normalizeId = (ref) => {
	const id = idOf(ref);
	return id ? String(id) : "";
};

const storageKeyFor = (userId) => `${STORAGE_PREFIX}${userId}`;

const toTimeMs = (val) => {
	if (!val) return 0;
	const ms = val instanceof Date ? val.getTime() : new Date(val).getTime();
	return Number.isFinite(ms) ? ms : 0;
};

const slimPerson = (person) => {
	if (!person) return null;
	if (typeof person !== "object") {
		const id = normalizeId(person);
		return id ? { _id: id } : null;
	}
	const _id = normalizeId(person);
	if (!_id) return null;
	const slim = { _id };
	if (typeof person.name === "string") slim.name = person.name;
	if (typeof person.profilePic === "string") {
		slim.profilePic = person.profilePic;
	} else if (typeof person.avatarUrl === "string") {
		slim.profilePic = person.avatarUrl;
	}
	if (person.lastActive !== undefined && person.lastActive !== null) {
		slim.lastActive = person.lastActive;
	}
	if (person.unavailable === true) {
		slim.unavailable = true;
	}
	return slim;
};

const slimParty = (party) => {
	if (party == null) return "";
	if (typeof party === "object") {
		const _id = normalizeId(party);
		if (!_id) return "";
		const slim = { _id };
		if (typeof party.name === "string") slim.name = party.name;
		if (typeof party.profilePic === "string") {
			slim.profilePic = party.profilePic;
		} else if (typeof party.avatarUrl === "string") {
			slim.profilePic = party.avatarUrl;
		}
		if (party.unavailable === true) slim.unavailable = true;
		return slim;
	}
	return String(party);
};

const slimMessage = (msg) => {
	if (!msg || typeof msg !== "object" || isTempMessage(msg)) return null;
	const _id = normalizeId(msg);
	if (!_id) return null;
	const sender = slimParty(msg.sender);
	const receiver = slimParty(msg.receiver ?? msg.recipient);
	if (!sender || !receiver) return null;

	const slim = {
		_id,
		sender,
		receiver,
		content: typeof msg.content === "string" ? msg.content : "",
		timestamp: msg.timestamp || msg.createdAt || "",
		read: Boolean(msg.read),
	};
	if (msg.isDeletedByAdmin) {
		slim.isDeletedByAdmin = true;
	}
	if (msg.isPhoto) slim.isPhoto = true;
	if (typeof msg.clientMessageId === "string" && msg.clientMessageId) {
		slim.clientMessageId = msg.clientMessageId;
	}
	return slim;
};

const slimInboxRow = (row) => {
	if (!row || typeof row !== "object") return null;
	const friend = slimPerson(row.friend);
	if (!friend) return null;
	const lastMessage = row.lastMessage && !isTempMessage(row.lastMessage)
		? slimMessage(row.lastMessage)
		: null;
	return {
		friend,
		lastMessage,
		unreadCount: Math.max(0, Number(row.unreadCount) || 0),
	};
};

const sortInboxRows = (rows) =>
	[...rows].sort(
		(a, b) => toTimeMs(b?.lastMessage?.timestamp) - toTimeMs(a?.lastMessage?.timestamp)
	);

const getStorage = () => {
	try {
		if (typeof globalThis !== "undefined" && globalThis.localStorage) {
			return globalThis.localStorage;
		}
	} catch {
		// Blocked storage (e.g. Safari private mode or restricted iframe)
	}
	return null;
};

const notify = (event) => {
	listeners.forEach((listener) => {
		try {
			listener(event);
		} catch {
			// Isolate subscriber errors
		}
	});
};

const trimThreadsMap = (threadsMap) => {
	while (threadsMap.size > MAX_THREADS) {
		let oldestKey = null;
		let oldestTime = Infinity;
		for (const [key, value] of threadsMap.entries()) {
			const updated = Number(value?.updatedAt) || 0;
			if (updated < oldestTime) {
				oldestTime = updated;
				oldestKey = key;
			}
		}
		if (oldestKey === null) break;
		threadsMap.delete(oldestKey);
	}
};

const hydrateEntryFromStorage = (uid) => {
	const entry = { inbox: null, threads: new Map() };
	const storage = getStorage();
	if (!storage) return entry;

	let raw;
	try {
		raw = storage.getItem(storageKeyFor(uid));
	} catch {
		return entry;
	}
	if (!raw || typeof raw !== "string") return entry;

	try {
		const parsed = JSON.parse(raw);
		if (!parsed || typeof parsed !== "object" || parsed.userId !== uid) {
			return entry;
		}
		if (Array.isArray(parsed.inbox)) {
			entry.inbox = parsed.inbox
				.map(slimInboxRow)
				.filter(Boolean)
				.slice(0, MAX_INBOX_ROWS);
		}
		if (parsed.threads && typeof parsed.threads === "object" && !Array.isArray(parsed.threads)) {
			const threadEntries = Object.entries(parsed.threads);
			for (const [partnerId, thread] of threadEntries) {
				if (!partnerId || !thread || !Array.isArray(thread.messages)) continue;
				const messages = thread.messages
					.map(slimMessage)
					.filter(Boolean)
					.slice(-MAX_MESSAGES_PER_THREAD);
				entry.threads.set(String(partnerId), {
					messages,
					hasMore: Boolean(thread.hasMore),
					updatedAt: Number(thread.updatedAt) || 0,
				});
			}
			trimThreadsMap(entry.threads);
		}
	} catch {
		// Corrupt JSON: discard stored entry safely
		try {
			storage.removeItem(storageKeyFor(uid));
		} catch {
			// Ignore storage errors
		}
	}
	return entry;
};

const getOrLoadEntry = (uid) => {
	knownUserIds.add(uid);
	let entry = memoryStore.get(uid);
	if (!entry) {
		entry = hydrateEntryFromStorage(uid);
		memoryStore.set(uid, entry);
	}
	return entry;
};

const serializeEntry = (uid, entry, maxThreads = MAX_THREADS) => {
	const threadsObj = {};
	const sortedThreads = Array.from(entry.threads.entries())
		.sort((a, b) => (b[1].updatedAt || 0) - (a[1].updatedAt || 0))
		.slice(0, maxThreads);

	for (const [partnerId, thread] of sortedThreads) {
		threadsObj[partnerId] = {
			messages: thread.messages.slice(-MAX_MESSAGES_PER_THREAD),
			hasMore: Boolean(thread.hasMore),
			updatedAt: thread.updatedAt || 0,
		};
	}

	return JSON.stringify({
		userId: uid,
		inbox: Array.isArray(entry.inbox) ? entry.inbox.slice(0, MAX_INBOX_ROWS) : null,
		threads: threadsObj,
	});
};

const persistEntry = (uid, entry) => {
	const storage = getStorage();
	if (!storage) return;
	const key = storageKeyFor(uid);
	try {
		storage.setItem(key, serializeEntry(uid, entry, MAX_THREADS));
	} catch {
		// Storage full or blocked: try persisting inbox only, otherwise keep in memory
		try {
			storage.setItem(key, serializeEntry(uid, entry, 0));
		} catch {
			// Ignore QuotaExceededError / SecurityError; in-memory cache still works
		}
	}
};

const cloneMessage = (m) => ({
	...m,
	sender: typeof m.sender === "object" && m.sender ? { ...m.sender } : m.sender,
	receiver: typeof m.receiver === "object" && m.receiver ? { ...m.receiver } : m.receiver,
});

const cloneInboxRow = (row) => ({
	friend: { ...row.friend },
	lastMessage: row.lastMessage ? cloneMessage(row.lastMessage) : null,
	unreadCount: row.unreadCount,
});

export function getInbox(userOrId) {
	const uid = normalizeId(userOrId);
	if (!uid) return null;
	const entry = getOrLoadEntry(uid);
	if (!Array.isArray(entry.inbox)) return null;
	return entry.inbox.map(cloneInboxRow);
}

export function setInbox(userOrId, rows) {
	const uid = normalizeId(userOrId);
	if (!uid || !Array.isArray(rows)) return;
	const entry = getOrLoadEntry(uid);
	const seen = new Set();
	const cleaned = [];
	for (const row of rows) {
		const slim = slimInboxRow(row);
		if (!slim || seen.has(slim.friend._id)) continue;
		seen.add(slim.friend._id);
		cleaned.push(slim);
	}
	entry.inbox = sortInboxRows(cleaned).slice(0, MAX_INBOX_ROWS);
	persistEntry(uid, entry);
	notify({ type: "inbox", userId: uid });
}

export function getThread(userOrId, partnerOrId) {
	const uid = normalizeId(userOrId);
	const pid = normalizeId(partnerOrId);
	if (!uid || !pid) return null;
	const entry = getOrLoadEntry(uid);
	const thread = entry.threads.get(pid);
	if (!thread) return null;
	return {
		messages: thread.messages.map(cloneMessage),
		hasMore: Boolean(thread.hasMore),
	};
}

export function setThread(userOrId, partnerOrId, messagesOrData, options = {}) {
	const uid = normalizeId(userOrId);
	const pid = normalizeId(partnerOrId);
	if (!uid || !pid) return;

	const rawList = Array.isArray(messagesOrData)
		? messagesOrData
		: (Array.isArray(messagesOrData?.messages) ? messagesOrData.messages : null);
	if (!rawList) return;

	const hasMoreInput = Array.isArray(messagesOrData)
		? Boolean(options.hasMore)
		: Boolean(messagesOrData?.hasMore ?? options.hasMore);

	const deduped = [];
	const seen = new Set();
	for (const raw of rawList) {
		const slim = slimMessage(raw);
		if (!slim || seen.has(slim._id)) continue;
		seen.add(slim._id);
		deduped.push(slim);
	}

	const truncated = deduped.length > MAX_MESSAGES_PER_THREAD;
	const capped = truncated ? deduped.slice(-MAX_MESSAGES_PER_THREAD) : deduped;

	const entry = getOrLoadEntry(uid);
	entry.threads.set(pid, {
		messages: capped,
		hasMore: hasMoreInput || truncated,
		updatedAt: Date.now(),
	});
	trimThreadsMap(entry.threads);
	persistEntry(uid, entry);
	notify({ type: "thread", userId: uid, partnerId: pid });
}

export function applyMessage(userOrId, msg, options = {}) {
	const uid = normalizeId(userOrId);
	if (!uid || !msg || isTempMessage(msg)) return false;

	const slim = slimMessage(msg);
	if (!slim) return false;

	const senderId = normalizeId(slim.sender);
	const receiverId = normalizeId(slim.receiver);
	if (senderId !== uid && receiverId !== uid) return false;

	const isMine = senderId === uid;
	const partnerId = isMine ? receiverId : senderId;
	if (!partnerId) return false;

	const entry = getOrLoadEntry(uid);
	let changed = false;

	// Update cached thread if present
	const existingThread = entry.threads.get(partnerId);
	if (existingThread) {
		const idx = existingThread.messages.findIndex((m) => m._id === slim._id);
		if (idx < 0) {
			const nextMessages = [...existingThread.messages, slim];
			const truncated = nextMessages.length > MAX_MESSAGES_PER_THREAD;
			existingThread.messages = truncated
				? nextMessages.slice(-MAX_MESSAGES_PER_THREAD)
				: nextMessages;
			if (truncated) existingThread.hasMore = true;
			existingThread.updatedAt = Date.now();
			changed = true;
		}
	}

	// Update cached inbox if loaded
	if (Array.isArray(entry.inbox)) {
		const existingIdx = entry.inbox.findIndex((r) => r.friend._id === partnerId);
		const existingRow = existingIdx >= 0 ? entry.inbox[existingIdx] : null;
		// A late copy of an older message must not replace a newer one.
		const alreadyLatest =
			existingRow?.lastMessage?._id === slim._id ||
			(slim.timestamp && toTimeMs(slim.timestamp) < toTimeMs(existingRow?.lastMessage?.timestamp));

		if (!alreadyLatest) {
			const otherParty = isMine ? (msg.receiver ?? msg.recipient) : msg.sender;
			const incomingFriend = slimPerson(otherParty);
			const friend = existingRow
				? {
					...existingRow.friend,
					...(incomingFriend?.name ? { name: incomingFriend.name } : {}),
					...(incomingFriend?.profilePic ? { profilePic: incomingFriend.profilePic } : {}),
				}
				: (incomingFriend || { _id: partnerId });

			const isActive = Boolean(options.isActive) || isChatVisible(partnerId);
			const unreadCount = isActive
				? 0
				: (existingRow?.unreadCount || 0) + (isMine ? 0 : 1);

			const updatedRow = {
				friend,
				lastMessage: slim,
				unreadCount,
			};

			const nextInbox = entry.inbox.filter((_, i) => i !== existingIdx);
			nextInbox.unshift(updatedRow);
			entry.inbox = sortInboxRows(nextInbox).slice(0, MAX_INBOX_ROWS);
			changed = true;
		}
	}

	if (changed) {
		persistEntry(uid, entry);
		notify({ type: "message", userId: uid, partnerId });
	}
	return changed;
}

export function applyRead(userOrId, partnerOrId, options = {}) {
	const uid = normalizeId(userOrId);
	const pid = normalizeId(partnerOrId);
	if (!uid || !pid) return false;

	const by = options.by === "partner" ? "partner" : "self";
	const entry = getOrLoadEntry(uid);
	let changed = false;

	if (Array.isArray(entry.inbox)) {
		entry.inbox = entry.inbox.map((row) => {
			if (row.friend._id !== pid) return row;
			let nextRow = row;

			if (by === "self") {
				if (row.unreadCount !== 0) {
					nextRow = { ...nextRow, unreadCount: 0 };
					changed = true;
				}
				if (nextRow.lastMessage && normalizeId(nextRow.lastMessage.sender) === pid && !nextRow.lastMessage.read) {
					nextRow = { ...nextRow, lastMessage: { ...nextRow.lastMessage, read: true } };
					changed = true;
				}
			} else if (nextRow.lastMessage && normalizeId(nextRow.lastMessage.receiver) === pid && !nextRow.lastMessage.read) {
				nextRow = { ...nextRow, lastMessage: { ...nextRow.lastMessage, read: true } };
				changed = true;
			}
			return nextRow;
		});
	}

	const thread = entry.threads.get(pid);
	if (thread) {
		let threadChanged = false;
		const nextMessages = thread.messages.map((m) => {
			if (m.read) return m;
			const matches = by === "self"
				? normalizeId(m.sender) === pid
				: normalizeId(m.receiver) === pid;
			if (!matches) return m;
			threadChanged = true;
			return { ...m, read: true };
		});
		if (threadChanged) {
			thread.messages = nextMessages;
			changed = true;
		}
	}

	if (changed) {
		persistEntry(uid, entry);
		notify({ type: "read", userId: uid, partnerId: pid });
	}
	return changed;
}

export function clear() {
	clearGeneration += 1;
	memoryStore.clear();
	inflightPrefetch.clear();

	const storage = getStorage();
	if (storage) {
		try {
			const keysToRemove = new Set(["activeChat"]);
			knownUserIds.forEach((uid) => keysToRemove.add(storageKeyFor(uid)));
			if (typeof storage.length === "number" && typeof storage.key === "function") {
				for (let i = 0; i < storage.length; i += 1) {
					const key = storage.key(i);
					if (typeof key === "string" && key.startsWith(STORAGE_PREFIX)) {
						keysToRemove.add(key);
					}
				}
			}
			keysToRemove.forEach((key) => {
				try {
					storage.removeItem(key);
				} catch {
					// Ignore storage errors
				}
			});
		} catch {
			// Ignore blocked storage errors
		}
	}

	knownUserIds.clear();
	notify({ type: "clear" });
}

export function subscribe(listener) {
	if (typeof listener !== "function") return () => {};
	listeners.add(listener);
	return () => {
		listeners.delete(listener);
	};
}

export function attachChatCacheSocket(userOrId, sock) {
	const uid = normalizeId(userOrId);
	if (!uid || !sock || typeof sock.on !== "function") return () => {};

	const handlePrivateMessage = (msg) => {
		applyMessage(uid, msg);
	};

	const handleMessagesRead = (payload) => {
		const readerId = normalizeId(payload?.readerId);
		if (readerId) {
			applyRead(uid, readerId, { by: "partner" });
		}
	};

	const handleChatRead = (event) => {
		const partnerId = normalizeId(event?.detail?.partnerId);
		if (partnerId) {
			applyRead(uid, partnerId, { by: "self" });
		}
	};

	sock.on("privateMessage", handlePrivateMessage);
	sock.on("messagesRead", handleMessagesRead);
	if (typeof window !== "undefined") {
		window.addEventListener(CHAT_READ_EVENT, handleChatRead);
	}

	return () => {
		sock.off?.("privateMessage", handlePrivateMessage);
		sock.off?.("messagesRead", handleMessagesRead);
		if (typeof window !== "undefined") {
			window.removeEventListener(CHAT_READ_EVENT, handleChatRead);
		}
	};
}

export async function prefetchChats(user, options = {}) {
	const uid = normalizeId(user);
	if (!uid) return { skipped: true, reason: "no-user" };

	if (typeof navigator !== "undefined" && navigator.connection?.saveData) {
		return { skipped: true, reason: "save-data" };
	}

	if (inflightPrefetch.has(uid)) {
		return inflightPrefetch.get(uid);
	}

	const { signal } = options;
	const gen = clearGeneration;
	const cancelled = () => Boolean(signal?.aborted) || gen !== clearGeneration;

	const run = (async () => {
		try {
			const inboxRes = await apiFetch(`/api/messages/recent/${encodeURIComponent(uid)}`, { signal });
			if (cancelled() || !inboxRes || !inboxRes.ok) {
				return { skipped: false, threadsPrefetched: 0 };
			}
			const chats = await inboxRes.json();
			if (cancelled() || !Array.isArray(chats)) {
				return { skipped: false, threadsPrefetched: 0 };
			}
			setInbox(uid, chats);

			const topPartners = [];
			const seen = new Set();
			for (const row of chats) {
				const pid = normalizeId(row?.friend);
				if (!pid || pid === uid || seen.has(pid)) continue;
				seen.add(pid);
				topPartners.push(pid);
				if (topPartners.length >= PREFETCH_THREAD_COUNT) break;
			}

			let threadsPrefetched = 0;
			for (const partnerId of topPartners) {
				if (cancelled()) break;
				try {
					const res = await apiFetch(
						`/api/messages/${encodeURIComponent(uid)}/${encodeURIComponent(partnerId)}?page=1&limit=${MAX_MESSAGES_PER_THREAD}&peek=1`,
						{ signal }
					);
					if (cancelled() || !res || !res.ok) continue;
					const data = await res.json();
					if (cancelled()) break;
					const msgs = Array.isArray(data)
						? data
						: (Array.isArray(data?.messages) ? data.messages : null);
					if (msgs) {
						setThread(uid, partnerId, msgs, { hasMore: Boolean(data?.hasMore) });
						threadsPrefetched += 1;
					}
				} catch {
					// Ignore individual thread fetch errors and continue with the next thread
				}
			}

			return { skipped: false, threadsPrefetched };
		} catch {
			return { skipped: false, threadsPrefetched: 0 };
		} finally {
			if (inflightPrefetch.get(uid) === run) {
				inflightPrefetch.delete(uid);
			}
		}
	})();

	inflightPrefetch.set(uid, run);
	return run;
}

// Signing out in another tab must empty this tab's copy too, or it would be saved again.
if (typeof window !== "undefined") {
	window.addEventListener("storage", (event) => {
		if (event.key === null || (event.key === "accessToken" && !event.newValue)) clear();
	});
}

const chatCache = {
	getInbox,
	setInbox,
	getThread,
	setThread,
	applyMessage,
	applyRead,
	clear,
	subscribe,
	prefetchChats,
	attachChatCacheSocket,
};

export default chatCache;
