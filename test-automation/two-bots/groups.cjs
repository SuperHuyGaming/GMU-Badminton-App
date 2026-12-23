// Three-user end-to-end browser test for group chats:
//   - Bot Alice (desktop 1366x768)
//   - Bot Bob   (phone 390x844, isMobile, hasTouch)
//   - Bot Cara  (desktop 1366x768)
//
// Standalone: start the local stack with `node run-all.cjs --serve`, then run `node groups.cjs`.
// Env overrides: WEB_URL (default http://localhost:5175), API_URL (default http://localhost:5199),
// HEADED=1, LIVE_MS (default 10000).
const path = require("path");
const fs = require("fs");

const { chromium } = require("@playwright/test"); // installed in test-automation/

const WEB = process.env.WEB_URL || "http://localhost:5175";
const API = process.env.API_URL || "http://localhost:5199";
const HEADED = process.env.HEADED === "1";
const LIVE_MS = Number(process.env.LIVE_MS || 10000); // how long to wait for a live (socket) update
const HERE = __dirname;
const SHOTS = path.join(HERE, "shots");
fs.mkdirSync(SHOTS, { recursive: true });

const RUN = Date.now().toString(36).slice(-5);
const PASSWORD = "TwoBots!2026";
const ALICE = { key: "alice", first: "Bot", last: "Alice", email: `alice.grp.${RUN}@gmu.edu`, name: "Bot Alice" };
const BOB = { key: "bob", first: "Bot", last: "Bob", email: `bob.grp.${RUN}@gmu.edu`, name: "Bot Bob" };
const CARA = { key: "cara", first: "Bot", last: "Cara", email: `cara.grp.${RUN}@gmu.edu`, name: "Bot Cara" };

const results = [];
const diag = {
	alice: { console: [], failed: [], blockedExternal: [], sockets: [] },
	bob: { console: [], failed: [], blockedExternal: [], sockets: [] },
	cara: { console: [], failed: [], blockedExternal: [], sockets: [] },
};
let stepNo = 0;
let A, B, C; // pages

function isLocal(url) {
	try {
		const u = new URL(url);
		return ["localhost", "127.0.0.1"].includes(u.hostname) || u.protocol === "data:" || u.protocol === "blob:";
	} catch {
		return true;
	}
}

async function attach(page, who) {
	const d = diag[who];
	page.on("console", (m) => {
		if (m.type() === "error") d.console.push({ step: stepNo, text: m.text().slice(0, 400) });
	});
	page.on("pageerror", (e) => d.console.push({ step: stepNo, text: "PAGEERROR " + String(e.message || e).slice(0, 400) }));
	page.on("response", (r) => {
		if (r.status() >= 400 && isLocal(r.url())) {
			d.failed.push({
				step: stepNo,
				status: r.status(),
				method: r.request().method(),
				url: r.url().replace(API, "API").replace(WEB, "WEB"),
			});
		}
	});
	page.on("requestfailed", (r) => {
		if (isLocal(r.url()) && !/websocket|socket\.io/.test(r.url())) {
			d.failed.push({ step: stepNo, status: "net-fail", method: r.method(), url: r.url(), error: r.failure()?.errorText });
		}
	});
	page.on("websocket", (ws) => d.sockets.push(ws.url()));
	// Safety net: never let the bots reach anything outside the local stack.
	await page.route("**/*", (route) => {
		const url = route.request().url();
		if (isLocal(url)) return route.continue();
		d.blockedExternal.push(url.slice(0, 160));
		return route.abort();
	});
}

async function shot(label) {
	const base = `groups-${String(stepNo).padStart(2, "0")}-${label.replace(/[^a-z0-9_-]+/gi, "_").slice(0, 50)}`;
	const files = [];
	for (const [who, p] of [["alice", A], ["bob", B], ["cara", C]]) {
		if (!p) continue;
		const f = `${base}-${who}.png`;
		try {
			await p.screenshot({ path: path.join(SHOTS, f) });
			files.push(f);
		} catch {
			/* ignore */
		}
	}
	return files;
}

async function step(name, fn) {
	stepNo++;
	const t0 = Date.now();
	let status = "PASS", evidence = "";
	try {
		const r = await fn();
		evidence = typeof r === "string" ? r : JSON.stringify(r ?? "ok");
	} catch (e) {
		status = e && e.skip ? "SKIP" : "FAIL";
		evidence = String((e && e.message) || e).split("\n").slice(0, 4).join(" | ").slice(0, 600);
	}
	const shots = status === "FAIL" ? await shot(name) : [];
	const rec = { n: stepNo, name, status, evidence, ms: Date.now() - t0, shots };
	results.push(rec);
	console.log(`${status.padEnd(4)} #${stepNo} ${name} :: ${evidence}`);
	return status === "PASS";
}

function fail(msg) { throw new Error(msg); }
function skip(msg) { const e = new Error(msg); e.skip = true; throw e; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

// Only VISIBLE matches count so hidden mobile/desktop copies don't fool .first().
async function visible(locator, timeout = LIVE_MS) {
	try {
		await locator.filter({ visible: true }).first().waitFor({ state: "visible", timeout });
		return true;
	} catch {
		return false;
	}
}

async function gone(locator, timeout = LIVE_MS) {
	const end = Date.now() + timeout;
	while (Date.now() < end) {
		if ((await locator.filter({ visible: true }).count().catch(() => 0)) === 0) return true;
		await sleep(250);
	}
	return false;
}

async function countVisible(locator) {
	return locator.filter({ visible: true }).count().catch(() => 0);
}

async function poll(fn, timeout = LIVE_MS) {
	const end = Date.now() + timeout;
	let last;
	while (Date.now() < end) {
		last = await fn().catch(() => undefined);
		if (last) return last;
		await sleep(250);
	}
	return last;
}

async function userOf(page) {
	return page.evaluate(() => JSON.parse(localStorage.getItem("user") || "null"));
}

// ---------------- account & friendship helpers ----------------
async function signUpUI(page, u) {
	await page.goto(WEB + "/auth");
	await page.getByRole("tab", { name: "Sign Up" }).click();
	await page.getByLabel("Email Address").fill(u.email);
	await page.getByLabel("Password").fill(PASSWORD);
	await page.getByRole("button", { name: "Next" }).click();
	await page.getByLabel("First Name").fill(u.first);
	await page.getByLabel("Last Name").fill(u.last);
	await page.getByRole("button", { name: "Next" }).click();
	await page.getByRole("button", { name: /Select skill level: C Level/ }).click();
	await page.getByRole("button", { name: "Complete Setup" }).click();
	const ok = await poll(async () => (await userOf(page))?.id, 30000);
	if (!ok) {
		const alert = await page.locator(".MuiAlert-message").first().textContent().catch(() => "");
		fail("sign-up did not log in. Alert: " + alert);
	}
	return ok;
}

async function onboardingUI(page) {
	const welcome = page.getByText("Welcome! One quick thing");
	if (!(await visible(welcome, 8000))) skip("onboarding wizard did not appear");
	await page.getByRole("combobox", { name: "School" }).click();
	await page.getByRole("option", { name: /George Mason University/ }).click();
	const finish = page.getByRole("button", { name: "Save" });
	const saved = page.waitForResponse((r) => r.url().includes("/api/profile") && r.request().method() === "PUT", { timeout: 15000 }).catch(() => null);
	await finish.click();
	const res = await saved;
	if (!(await gone(finish, 10000))) fail(`wizard still open after Save (PUT /api/profile -> ${res ? res.status() : "no request"})`);
	const done = await poll(async () => page.evaluate(() => JSON.parse(localStorage.getItem("user") || "null")?.onboardingComplete === true), 5000);
	if (!res?.ok() || !done) fail(`wizard closed but the account is not marked as set up (PUT /api/profile -> ${res ? res.status() : "none"})`);
	return `wizard finished; PUT /api/profile -> ${res ? res.status() : "none"}; account marked as set up`;
}

async function loginUI(page, u) {
	await page.evaluate(() => {
		localStorage.removeItem("accessToken");
		localStorage.removeItem("refreshToken");
		localStorage.removeItem("user");
	});
	await page.goto(WEB + "/auth");
	await page.getByLabel("Email Address").fill(u.email);
	await page.getByLabel("Password").fill(PASSWORD);
	await page.getByRole("button", { name: "Login", exact: true }).click();
	const user = await poll(async () => (await userOf(page))?.id, 15000);
	if (!user) fail("login did not store a user");
	return user;
}

async function makeFriends(fromPage, fromUser, fromId, toPage, toUser, toId) {
	await fromPage.goto(`${WEB}/profile/${toId}`);
	const addBtn = fromPage.getByRole("button", { name: new RegExp(`for ${esc(toUser.name)}$`) }).first();
	await addBtn.waitFor({ state: "visible", timeout: 15000 });
	await addBtn.click();
	const sentOk = await visible(fromPage.getByRole("button", { name: new RegExp(`cancel friend request to ${esc(toUser.name)}`, "i") }), 10000);
	if (!sentOk) fail(`${fromUser.name} -> ${toUser.name}: button did not change to Request Sent`);

	await toPage.goto(`${WEB}/profile/${fromId}`);
	const acceptBtn = toPage.getByRole("button", { name: new RegExp(`Accept Request for ${esc(fromUser.name)}`) }).first();
	if (!(await visible(acceptBtn, 15000))) {
		const labels = await toPage.getByRole("button", { name: new RegExp(`for ${esc(fromUser.name)}`) }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
		fail(`${toUser.name} did not see 'Accept Request' on ${fromUser.name}'s profile; buttons: ${JSON.stringify(labels)}`);
	}
	await acceptBtn.click();
	const friendsOk = await visible(toPage.getByRole("button", { name: new RegExp(`^Friends for ${esc(fromUser.name)}`) }), 10000);
	if (!friendsOk) fail(`${toUser.name} button did not switch to 'Friends' for ${fromUser.name}`);
	return `${fromUser.name} <-> ${toUser.name} are friends`;
}

// ---------------- group UI helpers ----------------
async function openGroupSettings(page) {
	const optBtn = page.getByRole("button", { name: "Group options" }).filter({ visible: true }).first();
	if (!(await visible(optBtn, 8000))) fail("'Group options' button not visible");
	await optBtn.click();
	const settingsItem = page.getByRole("menuitem", { name: "Group settings" });
	if (!(await visible(settingsItem, 5000))) fail("'Group settings' menu item not visible");
	await settingsItem.click();
	const dlg = page.getByRole("dialog", { name: "Group settings" });
	if (!(await visible(dlg, 8000))) fail("'Group settings' dialog did not open");
	// Wait for BackToClose to push its history state so closing or goBack() stays in sync.
	await poll(() => page.evaluate(() => JSON.stringify(window.history.state || "").includes("group-settings")), 3000);
	return dlg;
}

async function closeGroupSettings(page, dlg) {
	await dlg.getByRole("button", { name: "Close settings" }).click();
	if (!(await gone(dlg, 8000))) fail("'Group settings' dialog did not close");
	// Wait for BackToClose to pop its history entry before any subsequent open/navigation.
	await poll(() => page.evaluate(() => !JSON.stringify(window.history.state || "").includes("group-settings")), 3000);
}

async function sendGroupMessage(page, text) {
	const box = page.getByRole("textbox", { name: "Type a message" }).filter({ visible: true }).first();
	if (!(await visible(box, 10000))) fail("message composer not visible");
	const ready = await poll(async () => !(await box.isDisabled()), 10000);
	if (!ready) fail("message composer stayed disabled");
	await box.fill(text);
	await box.press("Enter");
}

async function assertMessageWithSenderAbove(page, expectedSenderFirstName, expectedText) {
	const log = page.getByRole("log").filter({ visible: true }).first();
	const bubble = log.getByRole("button", { name: new RegExp(esc(expectedText)) }).first();
	if (!(await visible(bubble, LIVE_MS))) fail(`message "${expectedText}" did not appear live`);

	const senderLabel = log.getByText(expectedSenderFirstName, { exact: true }).filter({ visible: true }).first();
	if (!(await visible(senderLabel, 4000))) fail(`sender first name "${expectedSenderFirstName}" not shown above "${expectedText}"`);

	const [labelBox, bubbleBox] = await Promise.all([senderLabel.boundingBox(), bubble.boundingBox()]);
	if (!labelBox || !bubbleBox || !(labelBox.y < bubbleBox.y)) {
		fail(`sender label "${expectedSenderFirstName}" (y=${labelBox?.y}) is not above message "${expectedText}" (y=${bubbleBox?.y})`);
	}
}

// ---------------- main ----------------
(async () => {
	const browser = await chromium.launch({ headless: !HEADED });
	const ctxA = await browser.newContext({ viewport: { width: 1366, height: 768 } });
	const ctxB = await browser.newContext({
		viewport: { width: 390, height: 844 },
		isMobile: true,
		hasTouch: true,
		deviceScaleFactor: 2,
		userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
	});
	const ctxC = await browser.newContext({ viewport: { width: 1366, height: 768 } });
	A = await ctxA.newPage();
	B = await ctxB.newPage();
	C = await ctxC.newPage();
	await attach(A, "alice");
	await attach(B, "bob");
	await attach(C, "cara");

	const ids = {};
	let groupId = "";

	// ===== Setup: Accounts & Friendships =====
	await step("setup_alice_signup_and_onboarding", async () => {
		ids.alice = await signUpUI(A, ALICE);
		const ob = await onboardingUI(A);
		return `${ALICE.email} (${ids.alice}); ${ob}`;
	});
	await step("setup_bob_phone_signup_and_onboarding", async () => {
		ids.bob = await signUpUI(B, BOB);
		const ob = await onboardingUI(B);
		return `${BOB.email} (${ids.bob}); ${ob}`;
	});
	await step("setup_cara_signup_and_onboarding", async () => {
		ids.cara = await signUpUI(C, CARA);
		const ob = await onboardingUI(C);
		return `${CARA.email} (${ids.cara}); ${ob}`;
	});

	if (!ids.alice || !ids.bob || !ids.cara) {
		console.log("Accounts could not be created; aborting.");
	} else {
		// Verify loginUI works cleanly only if needed; all three are already signed in after onboarding.
		void loginUI;

		await step("setup_friends_alice_bob_cara", async () => {
			const ab = await makeFriends(A, ALICE, ids.alice, B, BOB, ids.bob);
			const ac = await makeFriends(A, ALICE, ids.alice, C, CARA, ids.cara);
			const bc = await makeFriends(B, BOB, ids.bob, C, CARA, ids.cara);
			const apiHost = new URL(API).host;
			const socketsOk = await poll(
				async () =>
					diag.alice.sockets.some((u) => u.includes(apiHost)) &&
					diag.bob.sockets.some((u) => u.includes(apiHost)) &&
					diag.cara.sockets.some((u) => u.includes(apiHost)),
				10000,
			);
			if (!socketsOk) {
				fail(`websockets missing: alice=${diag.alice.sockets.length}, bob=${diag.bob.sockets.length}, cara=${diag.cara.sockets.length}`);
			}
			return `${ab}; ${ac}; ${bc}; all 3 sockets connected`;
		});

		// ===== 1. Alice creates a group =====
		await step("step01_alice_creates_group_smash_crew", async () => {
			await A.goto(`${WEB}/messages`);
			const newGroupBtn = A.getByRole("button", { name: "New group" });
			if (!(await visible(newGroupBtn, 15000))) fail("'New group' button not visible on /messages");
			await newGroupBtn.click();

			const dlg = A.getByRole("dialog", { name: "New group" });
			if (!(await visible(dlg, 8000))) fail("'New group' dialog did not open");

			// Wait until friends finish loading and FriendPicker renders "Search friends".
			const searchBox = dlg.getByLabel("Search friends");
			if (!(await visible(searchBox, 15000))) fail("'Search friends' box did not appear (friends may not have loaded)");

			await searchBox.fill("Bob");
			const bobBox = dlg.getByRole("checkbox", { name: "Bot Bob" });
			if (!(await visible(bobBox, 6000))) fail("'Bot Bob' checkbox not found after searching 'Bob'");
			await bobBox.click();
			if (!(await bobBox.isChecked())) fail("'Bot Bob' checkbox did not become checked");

			await searchBox.fill("Cara");
			const caraBox = dlg.getByRole("checkbox", { name: "Bot Cara" });
			if (!(await visible(caraBox, 6000))) fail("'Bot Cara' checkbox not found after searching 'Cara'");
			await caraBox.click();
			if (!(await caraBox.isChecked())) fail("'Bot Cara' checkbox did not become checked");

			const nameField = dlg.getByLabel(/Group name/i);
			await nameField.fill("Smash crew");

			const createBtn = dlg.getByRole("button", { name: "Create group" });
			if (await createBtn.isDisabled()) fail("'Create group' button stayed disabled after picking 2 friends");
			await createBtn.click();

			await A.waitForURL(/\/messages\?group=[a-f0-9]+/i, { timeout: 15000 });
			groupId = new URL(A.url()).searchParams.get("group") || "";
			if (!groupId) fail(`URL missing group id: ${A.url()}`);

			const header = A.getByRole("heading", { name: "Smash crew" });
			if (!(await visible(header, 10000))) fail("chat header did not show 'Smash crew'");
			return `created group ${groupId}; URL=${A.url()}; header='Smash crew'`;
		});

		// ===== 2. Bob (phone) sees group in inbox and taps to open full screen =====
		await step("step02_bob_phone_opens_group_from_inbox_fullscreen", async () => {
			await B.goto(`${WEB}/messages`);
			const row = B.getByRole("button", { name: /^Group chat Smash crew/ });
			if (!(await visible(row, 15000))) fail("Bob's phone inbox did not show a row starting with 'Group chat Smash crew'");
			await row.click();

			await B.waitForURL(/\/messages\?group=[a-f0-9]+/i, { timeout: 10000 });
			if (!(await visible(B.getByRole("heading", { name: "Smash crew" }), 10000))) {
				fail("group header 'Smash crew' not visible after tapping row");
			}
			const inboxHidden = await gone(B.getByTestId("mobile-inbox"), 5000);
			const log = B.getByRole("log").filter({ visible: true }).first();
			if (!(await visible(log, 10000))) fail("group message log not visible on Bob's phone");

			const fsCheck = await log.evaluate((el) => {
				let cur = el.parentElement;
				while (cur && cur !== document.body) {
					const cs = getComputedStyle(cur);
					if (cs.position === "fixed") {
						const r = cur.getBoundingClientRect();
						return { fixed: true, width: Math.round(r.width), height: Math.round(r.height), vw: window.innerWidth, vh: window.innerHeight };
					}
					cur = cur.parentElement;
				}
				return { fixed: false, vw: window.innerWidth, vh: window.innerHeight };
			});
			if (!inboxHidden || !fsCheck.fixed || fsCheck.width < fsCheck.vw - 2 || fsCheck.height < fsCheck.vh - 2) {
				fail(`group did not open full screen on phone: inboxHidden=${inboxHidden}, layout=${JSON.stringify(fsCheck)}`);
			}
			return `opened full screen (${fsCheck.width}x${fsCheck.height}), URL=${B.url()}`;
		});

		// ===== 3. Alice sends "Courts at 7?"; Bob and Cara see it live with "Bot" above =====
		await step("step03_alice_sends_message_live_for_bob_and_cara", async () => {
			// Have Cara open the group chat first so she receives Alice's message live without reloading.
			await C.goto(`${WEB}/messages`);
			const caraRow = C.getByRole("button", { name: /^Group chat Smash crew/ });
			if (!(await visible(caraRow, 15000))) fail("Cara's inbox did not show 'Group chat Smash crew'");
			await caraRow.click();
			await C.waitForURL(/\/messages\?group=[a-f0-9]+/i, { timeout: 10000 });
			if (!(await visible(C.getByRole("heading", { name: "Smash crew" }), 10000))) {
				fail("Cara's group header did not render 'Smash crew'");
			}
			// Wait for initial load to finish so Cara's socket listeners are settled.
			if (!(await visible(C.getByRole("textbox", { name: "Type a message" }), 10000))) {
				fail("Cara's group composer not ready");
			}

			await sendGroupMessage(A, "Courts at 7?");
			if (!(await visible(A.getByRole("log").getByText("Courts at 7?"), 8000))) {
				fail("Alice did not see her own message 'Courts at 7?'");
			}

			await assertMessageWithSenderAbove(B, "Bot", "Courts at 7?");
			await assertMessageWithSenderAbove(C, "Bot", "Courts at 7?");
			return "Bob and Cara received 'Courts at 7?' live with 'Bot' shown above it";
		});

		// ===== 4. Bob replies "I'm in"; Alice sees it live + "Seen by" =====
		await step("step04_bob_replies_live_and_seen_by_for_alice", async () => {
			await sendGroupMessage(B, "I'm in");
			if (!(await visible(B.getByRole("log").getByText("I'm in"), 8000))) {
				fail("Bob did not see his own reply 'I'm in'");
			}
			if (!(await visible(A.getByRole("log").getByText("I'm in"), LIVE_MS))) {
				fail("Alice did not see Bob's reply 'I'm in' live");
			}
			if (!(await visible(C.getByRole("log").getByText("I'm in"), LIVE_MS))) {
				fail("Cara did not see Bob's reply 'I'm in' live");
			}

			const seenEl = A.getByRole("log").getByText(/^Seen by /);
			if (!(await visible(seenEl, LIVE_MS))) {
				fail("'Seen by' did not appear for Alice once Bob and Cara had the chat open");
			}
			const seenText = (await seenEl.first().textContent().catch(() => "")).trim();
			return `Alice saw "I'm in" live and read receipt "${seenText}"`;
		});

		// ===== 5. Cara (non-admin) checks settings and toggles Mute notifications =====
		await step("step05_cara_non_admin_settings_and_mute_persists", async () => {
			let dlg = await openGroupSettings(C);

			if (!(await visible(dlg.getByText("Members (3)"), 6000))) {
				fail("Cara's settings did not show 'Members (3)'");
			}
			const memberItems = dlg.getByRole("list", { name: "Group members" }).getByRole("listitem");
			const memberCount = await memberItems.count();
			if (memberCount !== 3) fail(`expected 3 member rows, found ${memberCount}`);

			const renameFields = await dlg.getByRole("textbox", { name: /Group name/i }).count();
			if (renameFields > 0) fail(`non-admin Cara saw ${renameFields} rename field(s)`);

			const optionBtns = await dlg.getByRole("button", { name: /^Options for / }).count();
			if (optionBtns > 0) fail(`non-admin Cara saw ${optionBtns} 'Options for ...' button(s)`);

			const muteSwitch = dlg.getByRole("switch", { name: "Mute notifications" });
			if (!(await visible(muteSwitch, 5000))) fail("'Mute notifications' switch not visible");
			if (await muteSwitch.isChecked()) fail("'Mute notifications' was already checked before toggle");

			const muteRes = C.waitForResponse((r) => r.url().includes("/mute") && r.request().method() === "PUT", { timeout: 10000 }).catch(() => null);
			await muteSwitch.click();
			const res = await muteRes;
			if (!res || !res.ok()) fail(`PUT /mute failed: ${res ? res.status() : "no response"}`);
			const onAfterToggle = await poll(async () => (await muteSwitch.isChecked()) && !(await muteSwitch.isDisabled()), 6000);
			if (!onAfterToggle) fail("'Mute notifications' did not settle in the ON state");

			await closeGroupSettings(C, dlg);
			dlg = await openGroupSettings(C);
			const persistedSwitch = dlg.getByRole("switch", { name: "Mute notifications" });
			const stayedOn = await poll(async () => persistedSwitch.isChecked(), 5000);
			await closeGroupSettings(C, dlg);

			if (!stayedOn) fail("'Mute notifications' did not stay ON after closing and reopening settings");
			return "Members (3), no rename field, no member option buttons; Mute stayed ON after reopen";
		});

		// ===== 6. Alice (admin) renames group to "Friday smash" =====
		await step("step06_alice_renames_group_bob_and_cara_see_live", async () => {
			const dlg = await openGroupSettings(A);
			const nameField = dlg.getByRole("textbox", { name: "Group name" });
			if (!(await visible(nameField, 6000))) fail("admin Alice did not see 'Group name' input in settings");
			await nameField.fill("Friday smash");

			const saveBtn = dlg.getByRole("button", { name: "Save", exact: true });
			const renameRes = A.waitForResponse((r) => r.url().includes("/name") && r.request().method() === "PUT", { timeout: 10000 }).catch(() => null);
			await saveBtn.click();
			const res = await renameRes;
			if (!res || !res.ok()) fail(`PUT /name failed: ${res ? res.status() : "no response"}`);
			await poll(async () => saveBtn.isDisabled(), 6000);
			await closeGroupSettings(A, dlg);

			const note = "Bot Alice named the group Friday smash";
			const bobTitle = await visible(B.getByRole("heading", { name: "Friday smash" }), LIVE_MS);
			const caraTitle = await visible(C.getByRole("heading", { name: "Friday smash" }), LIVE_MS);
			const bobNote = await visible(B.getByRole("log").getByText(note), LIVE_MS);
			const caraNote = await visible(C.getByRole("log").getByText(note), LIVE_MS);
			if (!bobTitle || !caraTitle || !bobNote || !caraNote) {
				fail(`live rename check failed: bobTitle=${bobTitle}, caraTitle=${caraTitle}, bobNote=${bobNote}, caraNote=${caraNote}`);
			}
			return `renamed to 'Friday smash'; Bob & Cara saw new title and note "${note}" live`;
		});

		// ===== 7. Alice removes Cara =====
		await step("step07_alice_removes_cara", async () => {
			const dlg = await openGroupSettings(A);
			const caraOpts = dlg.getByRole("button", { name: "Options for Bot Cara" });
			if (!(await visible(caraOpts, 6000))) fail("'Options for Bot Cara' button not visible");
			await caraOpts.click();

			const removeItem = A.getByRole("menuitem", { name: "Remove from group" });
			if (!(await visible(removeItem, 5000))) fail("'Remove from group' menu item not visible");
			await removeItem.click();

			const confirmDlg = A.getByRole("dialog", { name: "Remove member?" });
			if (!(await visible(confirmDlg, 6000))) fail("'Remove member?' confirmation dialog did not open");
			await confirmDlg.getByRole("button", { name: "Remove", exact: true }).click();
			if (!(await gone(confirmDlg, 10000))) fail("'Remove member?' dialog did not close");
			if (!(await visible(dlg.getByText("Members (2)"), 8000))) fail("Alice's settings did not update to 'Members (2)'");
			await closeGroupSettings(A, dlg);

			const caraNotice = await visible(C.getByText("You're no longer in this group."), LIVE_MS);
			const caraInboxGone = await gone(C.getByRole("button", { name: /^Group chat (Friday smash|Smash crew)/ }), LIVE_MS);
			const caraCantSend = await gone(C.getByRole("textbox", { name: "Type a message" }), LIVE_MS);
			const bobNote = await visible(B.getByRole("log").getByText("Bot Alice removed Bot Cara"), LIVE_MS);
			if (!caraNotice || !caraInboxGone || !caraCantSend || !bobNote) {
				fail(`remove check failed: caraNotice=${caraNotice}, caraInboxGone=${caraInboxGone}, caraCantSend=${caraCantSend}, bobNote=${bobNote}`);
			}
			return "Cara saw 'You're no longer in this group.' with no message box, and the group vanished from her inbox; Bob saw 'Bot Alice removed Bot Cara'";
		});

		// ===== 8. Bob reports Alice's message "Courts at 7?" =====
		await step("step08_bob_reports_alice_message", async () => {
			const bubble = B.getByRole("log").getByRole("button", { name: /Bot Alice: Courts at 7\?/ }).first();
			if (!(await visible(bubble, 8000))) fail("Alice's message 'Courts at 7?' not found in Bob's chat");
			await bubble.scrollIntoViewIfNeeded();

			const reportDlg = B.getByRole("dialog", { name: "Report this message?" });
			await bubble.click({ button: "right" }).catch(() => {});
			if (!(await visible(reportDlg, 2500))) {
				await bubble.dispatchEvent("contextmenu");
			}
			if (!(await visible(reportDlg, 6000))) fail("'Report this message?' dialog did not open");

			const reportBtn = reportDlg.getByRole("button", { name: "Report", exact: true });
			await reportBtn.click();

			const confirmed = await visible(B.getByText(/Thanks\. An admin will look at it\./i), 8000);
			const dlgClosed = await gone(reportDlg, 8000);
			await poll(() => B.evaluate(() => !JSON.stringify(window.history.state || "").includes('"report"')), 3000);

			if (!confirmed || !dlgClosed) {
				fail(`report check failed: confirmed=${confirmed}, dlgClosed=${dlgClosed}`);
			}
			return "reported 'Courts at 7?'; confirmation toast appeared and dialog closed";
		});

		// ===== 9. Alice leaves the group =====
		await step("step09_alice_leaves_group_bob_becomes_admin", async () => {
			const dlg = await openGroupSettings(A);
			await dlg.getByRole("button", { name: "Leave group" }).click();

			const confirmDlg = A.getByRole("dialog", { name: "Leave group?" });
			if (!(await visible(confirmDlg, 6000))) fail("'Leave group?' confirmation dialog did not open");
			await confirmDlg.getByRole("button", { name: "Leave", exact: true }).click();

			const backOnInbox = await poll(async () => {
				const u = new URL(A.url());
				return u.pathname === "/messages" && !u.searchParams.get("group");
			}, 12000);
			const aliceInboxGone = await gone(A.getByRole("button", { name: /^Group chat (Friday smash|Smash crew)/ }), LIVE_MS);
			const bobLeftNote = await visible(B.getByRole("log").getByText("Bot Alice left the group"), LIVE_MS);
			const bobAdminNote = await visible(B.getByRole("log").getByText("Bot Bob is now the admin"), LIVE_MS);

			if (!backOnInbox || !aliceInboxGone || !bobLeftNote || !bobAdminNote) {
				fail(`leave check failed: backOnInbox=${backOnInbox} (url=${A.url()}), aliceInboxGone=${aliceInboxGone}, bobLeftNote=${bobLeftNote}, bobAdminNote=${bobAdminNote}`);
			}
			return "Alice returned to /messages with group removed; Bob saw 'Bot Alice left the group' and 'Bot Bob is now the admin'";
		});

		// ===== 10. Phone back swipe: Bob opens settings and presses browser Back =====
		await step("step10_bob_phone_back_closes_settings_stays_in_chat", async () => {
			const dlg = await openGroupSettings(B);
			// Small settle after BackToClose pushes its history entry so popstate triggers closeRef.
			await sleep(200);

			await B.goBack();
			const settingsClosed = await gone(dlg, 8000);
			const currentUrl = B.url();
			const stillOnGroupUrl = new URL(currentUrl).searchParams.get("group") === groupId;
			const headerStillVisible = await visible(B.getByRole("heading", { name: "Friday smash" }), 5000);
			const logStillVisible = await visible(B.getByRole("log"), 5000);
			const inboxShown = (await countVisible(B.getByTestId("mobile-inbox"))) > 0;

			if (!settingsClosed || !stillOnGroupUrl || !headerStillVisible || !logStillVisible || inboxShown) {
				fail(
					`phone back check failed: settingsClosed=${settingsClosed}, stillOnGroupUrl=${stillOnGroupUrl} (${currentUrl}), header=${headerStillVisible}, log=${logStillVisible}, inboxShown=${inboxShown}`,
				);
			}
			return `goBack() closed settings and stayed in group chat (${currentUrl})`;
		});
	}

	// ===== Diagnostics =====
	await step("no_requests_to_live_site", async () => {
		const allBlocked = [...diag.alice.blockedExternal, ...diag.bob.blockedExternal, ...diag.cara.blockedExternal];
		const live = allBlocked.filter((u) => /onrender\.com|gmu-badminton/i.test(u));
		if (live.length) fail(`app tried to reach the live site (blocked by harness): ${[...new Set(live)].slice(0, 5).join(", ")}`);
		return `0 live-site requests; external requests blocked: ${allBlocked.length}`;
	});

	// Environment noise (not app bugs): absent local Java court service on :8081 and aborted external resources.
	const envNoise = (t) => /ERR_FAILED|net::ERR_|Failed to load resource|Failed to fetch RAC schedule/.test(t);
	for (const who of ["alice", "bob", "cara"]) {
		const d = diag[who];
		d.environmentNoise = {
			javaCourtService8081: d.failed.filter((x) => /:8081\//.test(x.url)).length,
			consoleNetworkNoise: d.console.filter((e) => envNoise(e.text)).length,
		};
		await step(`${who}_no_console_errors`, async () => {
			const errs = d.console.filter((e) => !envNoise(e.text));
			const uniq = [...new Map(errs.map((e) => [e.text.slice(0, 120), e])).values()];
			if (errs.length) {
				fail(`${errs.length} console errors (${uniq.length} distinct): ${uniq.slice(0, 5).map((e) => `[step ${e.step}] ${e.text.slice(0, 200)}`).join(" || ")}`);
			}
			return `none (ignored environment noise: ${d.environmentNoise.consoleNetworkNoise})`;
		});
		await step(`${who}_no_unexpected_failed_requests`, async () => {
			const f = d.failed.filter((x) => !/:8081\//.test(x.url));
			if (f.length) {
				fail(`${f.length} failed: ${f.slice(0, 8).map((x) => `[step ${x.step}] ${x.status} ${x.method} ${x.url}`).join(" || ")}`);
			}
			return `no local API request returned >= 400 (ignored ${d.environmentNoise.javaCourtService8081} calls to :8081)`;
		});
	}

	await browser.close();
	const summary = {
		pass: results.filter((r) => r.status === "PASS").length,
		fail: results.filter((r) => r.status === "FAIL").length,
		skip: results.filter((r) => r.status === "SKIP").length,
	};
	const out = {
		run: RUN,
		at: new Date().toISOString(),
		web: WEB,
		api: API,
		accounts: { alice: ALICE.email, bob: BOB.email, cara: CARA.email, password: PASSWORD, ids },
		groupId,
		summary,
		steps: results,
		diagnostics: diag,
	};
	fs.writeFileSync(path.join(HERE, "groups-report.json"), JSON.stringify(out, null, 2));
	console.log(`PASS ${summary.pass} / FAIL ${summary.fail} / SKIP ${summary.skip}`);
	process.exit(summary.fail ? 1 : 0);
})().catch((e) => {
	console.error("groups.cjs crashed:", e);
	try {
		fs.writeFileSync(path.join(HERE, "groups-report.json"), JSON.stringify({ crashed: String(e.stack || e), steps: results, diagnostics: diag }, null, 2));
	} catch {
		/* ignore */
	}
	process.exit(1);
});
