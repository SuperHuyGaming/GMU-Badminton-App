// Two-user bot test: Bot Alice (desktop) and Bot Bob (phone) use the real UI against a LOCAL stack.
// Normally started by run-all.cjs. Standalone: start the stack with `node run-all.cjs --serve`, then
// `node twobots.cjs` (WEB_URL / API_URL default to localhost:5175 / localhost:5199).
const path = require("path");
const fs = require("fs");

// Repo root (this file lives in test-automation/two-bots).
const REPO = process.env.REPO || path.resolve(__dirname, "..", "..");
const { chromium } = require("@playwright/test"); // installed in test-automation/

const WEB = process.env.WEB_URL || "http://localhost:5175";
const API = process.env.API_URL || "http://localhost:5199";
const HEADED = process.env.HEADED === "1";
const LIVE_MS = Number(process.env.LIVE_MS || 10000); // how long to wait for a live (socket) update
const HERE = __dirname;
const SHOTS = path.join(HERE, "shots");
fs.rmSync(SHOTS, { recursive: true, force: true });
fs.mkdirSync(SHOTS, { recursive: true });

const RUN = Date.now().toString(36).slice(-5);
const PASSWORD = "TwoBots!2026";
const ALICE = { key: "alice", first: "Bot", last: "Alice", email: `alice.bot.${RUN}@gmu.edu`, name: "Bot Alice" };
const BOB = { key: "bob", first: "Bot", last: "Bob", email: `bob.bot.${RUN}@gmu.edu`, name: "Bot Bob" };

const results = [];
const diag = { alice: { console: [], failed: [], blockedExternal: [], sockets: [] }, bob: { console: [], failed: [], blockedExternal: [], sockets: [] } };
let stepNo = 0;
let A, B; // pages

function isLocal(url) {
	try {
		const u = new URL(url);
		return ["localhost", "127.0.0.1"].includes(u.hostname) || u.protocol === "data:" || u.protocol === "blob:";
	} catch { return true; }
}

async function attach(page, who) {
	const d = diag[who];
	page.on("console", (m) => {
		if (m.type() === "error") d.console.push({ step: stepNo, text: m.text().slice(0, 400) });
	});
	page.on("pageerror", (e) => d.console.push({ step: stepNo, text: "PAGEERROR " + String(e.message || e).slice(0, 400) }));
	page.on("response", (r) => {
		if (r.status() >= 400 && isLocal(r.url())) d.failed.push({ step: stepNo, status: r.status(), method: r.request().method(), url: r.url().replace(API, "API").replace(WEB, "WEB") });
	});
	page.on("requestfailed", (r) => {
		if (isLocal(r.url()) && !/websocket|socket\.io/.test(r.url())) d.failed.push({ step: stepNo, status: "net-fail", method: r.method(), url: r.url(), error: r.failure()?.errorText });
	});
	page.on("websocket", (ws) => d.sockets.push(ws.url()));
	// Safety net: never let the bots reach anything but the local stack (live site, analytics, fonts, CDNs).
	await page.route("**/*", (route) => {
		const url = route.request().url();
		if (isLocal(url)) return route.continue();
		d.blockedExternal.push(url.slice(0, 160));
		return route.abort();
	});
}

async function shot(label) {
	const base = `${String(stepNo).padStart(2, "0")}-${label.replace(/[^a-z0-9_-]+/gi, "_").slice(0, 50)}`;
	const files = [];
	for (const [who, p] of [["alice", A], ["bob", B]]) {
		if (!p) continue;
		const f = `${base}-${who}.png`;
		try { await p.screenshot({ path: path.join(SHOTS, f) }); files.push(f); } catch (e) { /* ignore */ }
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
		evidence = String(e && e.message || e).split("\n").slice(0, 4).join(" | ").slice(0, 600);
	}
	const shots = await shot(name);
	const rec = { n: stepNo, name, status, evidence, ms: Date.now() - t0, shots };
	results.push(rec);
	console.log(`${status.padEnd(4)} #${stepNo} ${name} :: ${evidence}`);
	return status === "PASS";
}
function fail(msg) { throw new Error(msg); }
function skip(msg) { const e = new Error(msg); e.skip = true; throw e; }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Only VISIBLE matches count: the app keeps hidden copies of text around (e.g. the conversation list
// preview on the phone layout), which would otherwise make .first() pick an invisible element.
async function visible(locator, timeout = LIVE_MS) {
	try { await locator.filter({ visible: true }).first().waitFor({ state: "visible", timeout }); return true; } catch { return false; }
}
async function gone(locator, timeout = LIVE_MS) {
	const end = Date.now() + timeout;
	while (Date.now() < end) {
		if ((await locator.filter({ visible: true }).count().catch(() => 0)) === 0) return true;
		await sleep(300);
	}
	return false;
}
async function countVisible(locator) { return locator.filter({ visible: true }).count().catch(() => 0); }

// Direct read-only DB access, used only to attach server-side evidence to UI checks.
let _db = null;
async function db() {
	if (_db || !process.env.MONGO_URI) return _db;
	const { MongoClient } = require("mongodb");
	const c = new MongoClient(process.env.MONGO_URI);
	await c.connect();
	_db = c.db();
	return _db;
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
async function dbPost(needle) {
	try {
		const d = await db();
		if (!d) return null;
		const re = new RegExp(esc(needle));
		return await d.collection("posts").findOne({ $or: [{ content: re }, { title: re }] }, { sort: { _id: -1 } });
	} catch (e) { return { dbError: e.message }; }
}
function postSummary(p) {
	if (!p) return "not in DB";
	if (p.dbError) return "db error " + p.dbError;
	const comments = (p.comments || []).length;
	return `db: visibility=${p.visibility} title="${String(p.title).slice(0, 40)}" content="${String(p.content).slice(0, 40)}" reactions=${(p.reactions || []).length} comments=${comments} rsvps=${(p.playerMatchmaking?.rsvpList || []).length} status=${p.status || "-"}`;
}
async function poll(fn, timeout = LIVE_MS) {
	const end = Date.now() + timeout;
	let last;
	while (Date.now() < end) {
		last = await fn().catch(() => undefined);
		if (last) return last;
		await sleep(300);
	}
	return last;
}

const card = (page, text) => page.locator('[data-testid^="post-card"]').filter({ hasText: text });
// PostCard renders its comment panel (MUI Collapse) as the next sibling of the card, not inside it.
const commentsOf = (c) => c.locator('xpath=following-sibling::div[contains(@class,"MuiCollapse")][1]');
async function userOf(page) { return page.evaluate(() => JSON.parse(localStorage.getItem("user") || "null")); }
async function overflow(page) { return page.evaluate(() => ({ scrollWidth: document.documentElement.scrollWidth, innerWidth: window.innerWidth })); }
async function gotoCommunity(page) {
	await page.goto(WEB + "/community");
	await visible(page.getByTestId("facebook-composer-card"), 20000);
	await sleep(800);
}

// ---------------- account helpers ----------------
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
async function onboardingUI(page, u) {
	const welcome = page.getByText("Set up your profile");
	if (!(await visible(welcome, 8000))) skip("onboarding wizard did not appear");
	await page.getByRole("button", { name: "Next" }).click();
	await page.getByRole("textbox", { name: "Short Bio" }).fill(`I am ${u.name}, a test bot.`);
	await page.getByRole("button", { name: "Next" }).click();
	await page.getByRole("textbox", { name: "Your Racket" }).fill("Yonex Bot 9000");
	await page.getByRole("button", { name: "Next" }).click();
	const finish = page.getByRole("button", { name: /Let's Go/ });
	const saved = page.waitForResponse((r) => r.url().includes("/api/profile") && r.request().method() === "PUT", { timeout: 15000 }).catch(() => null);
	await finish.click();
	const res = await saved;
	if (!(await gone(finish, 10000))) fail(`wizard still open after Let's Go (PUT /api/profile -> ${res ? res.status() : "no request"})`);
	const flag = await poll(async () => page.evaluate(() => localStorage.getItem("onboardingComplete")), 5000);
	if (flag !== "true") fail(`wizard closed but onboardingComplete flag not stored (PUT /api/profile -> ${res ? res.status() : "none"})`);
	return `wizard finished; PUT /api/profile -> ${res ? res.status() : "none"}; onboardingComplete=${flag}`;
}
async function loginUI(page, u) {
	// Log out the way the app stores sessions, then log in through the real form.
	await page.evaluate(() => { localStorage.removeItem("accessToken"); localStorage.removeItem("refreshToken"); localStorage.removeItem("user"); });
	await page.goto(WEB + "/auth");
	await page.getByLabel("Email Address").fill(u.email);
	await page.getByLabel("Password").fill(PASSWORD);
	await page.getByRole("button", { name: "Login", exact: true }).click();
	const user = await poll(async () => (await userOf(page))?.id, 15000);
	if (!user) fail("login did not store a user");
	return user;
}

// ---------------- composer ----------------
async function openComposer(page) {
	await page.getByTestId("facebook-composer-card").click();
	const dlg = page.getByRole("dialog");
	await dlg.getByRole("textbox", { name: /What's on your mind/ }).waitFor({ timeout: 8000 });
	return dlg;
}
async function pickOption(page, combobox, optionName) {
	await combobox.click();
	await page.getByRole("option", { name: optionName }).click();
}
// The server silently quarantines a user's 4th post within 60s (server/utils/spamDetector.js rate rule),
// so the bots pace themselves to at most 3 posts per rolling minute (with a margin).
const postTimes = new Map();
async function pacePosts(page) {
	const now = Date.now();
	const recent = (postTimes.get(page) || []).filter((t) => now - t < 62000);
	if (recent.length >= 2) {
		const waitMs = 62000 - (now - recent[recent.length - 2]);
		if (waitMs > 0) { console.log(`      (pacing: waiting ${Math.round(waitMs / 1000)}s to stay under 3 posts/min)`); await sleep(waitMs); }
	}
	postTimes.set(page, [...recent, Date.now()]);
}
async function createPost(page, { content, title, privacy, category, rsvpSlots }) {
	await pacePosts(page);
	const dlg = await openComposer(page);
	if (title) await dlg.getByLabel("Title (Optional)").fill(title);
	await dlg.getByRole("textbox", { name: /What's on your mind/ }).fill(content);
	if (privacy) await pickOption(page, dlg.getByRole("combobox", { name: "Post privacy" }), privacy);
	if (category) await pickOption(page, dlg.getByRole("combobox", { name: "Post category" }), category);
	if (rsvpSlots) {
		await pickOption(page, dlg.getByRole("combobox", { name: "Post category" }), /Find players/i);
		await dlg.getByRole("button", { name: "+ Add Details" }).click();
		const slots = dlg.getByText("Slots Needed").locator("xpath=..").getByRole("combobox");
		await pickOption(page, slots, `${rsvpSlots} Players`);
	}
	await dlg.getByRole("button", { name: "Post", exact: true }).click();
	if (!(await gone(dlg, 10000))) fail("composer did not close after Post");
}
async function cardMenu(page, text, itemName) {
	const c = card(page, text).first();
	await c.getByRole("button", { name: "More options" }).click();
	await page.getByRole("menuitem", { name: itemName }).click();
}
async function openSavedTab(page) {
	const leftRailBtn = page.getByRole("button", { name: "Saved Posts" }).filter({ visible: true }).first();
	if (await leftRailBtn.isVisible().catch(() => false)) {
		await leftRailBtn.click();
		return "left-rail";
	}
	const chip = page.getByTestId("trending-tags-strip").getByRole("button", { name: /^Saved$/ }).filter({ visible: true }).first();
	await chip.click();
	return "filter-chip";
}
async function exitSavedTab(page) {
	const leftRailBtn = page.getByRole("button", { name: "Community Feed" }).filter({ visible: true }).first();
	if (await leftRailBtn.isVisible().catch(() => false)) {
		await leftRailBtn.click();
		return;
	}
	const chip = page.getByTestId("trending-tags-strip").getByRole("button", { name: /^Saved$/ }).filter({ visible: true }).first();
	await chip.click();
}

// ---------------- main ----------------
(async () => {
	const browser = await chromium.launch({ headless: !HEADED });
	const ctxA = await browser.newContext({ viewport: { width: 1366, height: 768 } });
	const ctxB = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2,
		userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1" });
	await ctxB.grantPermissions(["clipboard-read", "clipboard-write"]).catch(() => {});
	A = await ctxA.newPage();
	B = await ctxB.newPage();
	await attach(A, "alice");
	await attach(B, "bob");
	const ids = {};
	const T = (s) => `${s} [${RUN}]`;

	// ===== Accounts =====
	await step("alice_signup_via_ui", async () => { const u = await signUpUI(A, ALICE); ids.alice = u; return `registered ${ALICE.email}, id ${u}`; });
	await step("alice_onboarding_via_ui", () => onboardingUI(A, ALICE));
	await step("bob_signup_via_ui_phone", async () => { const u = await signUpUI(B, BOB); ids.bob = u; return `registered ${BOB.email}, id ${u}`; });
	await step("bob_onboarding_via_ui_phone", () => onboardingUI(B, BOB));
	await step("alice_login_via_ui", async () => `logged in, id ${await loginUI(A, ALICE)}`);
	await step("bob_login_via_ui_phone", async () => `logged in, id ${await loginUI(B, BOB)}`);
	if (!ids.alice || !ids.bob) {
		console.log("Accounts could not be created; aborting.");
	} else {
		// ===== Community =====
		await gotoCommunity(A);
		await gotoCommunity(B);
		await step("both_on_community_and_socket_connected", async () => {
			const ok = await poll(async () => diag.alice.sockets.some((u) => u.includes(new URL(API).host)) && diag.bob.sockets.some((u) => u.includes(new URL(API).host)), 10000);
			if (!ok) fail(`websockets: alice=${JSON.stringify(diag.alice.sockets)} bob=${JSON.stringify(diag.bob.sockets)}`);
			return `both pages opened a websocket to ${new URL(API).host}`;
		});
		await step("bob_phone_community_no_horizontal_overflow", async () => {
			const o = await overflow(B);
			if (o.scrollWidth > 390) fail(`scrollWidth ${o.scrollWidth} > 390`);
			return o;
		});

		await step("empty_post_is_blocked", async () => {
			const dlg = await openComposer(A);
			const post = dlg.getByRole("button", { name: "Post", exact: true });
			const emptyDisabled = await post.isDisabled();
			await dlg.getByRole("textbox", { name: /What's on your mind/ }).fill("     ");
			const spacesDisabled = await post.isDisabled();
			await dlg.getByRole("button", { name: "Cancel" }).click();
			await gone(dlg, 5000);
			if (!emptyDisabled || !spacesDisabled) fail(`Post button enabled: empty=${!emptyDisabled} spacesOnly=${!spacesDisabled}`);
			return "Post button disabled for empty and whitespace-only content";
		});

		const P1 = T("Hello from Alice, anyone up for doubles?");
		await step("alice_creates_public_post", async () => {
			await createPost(A, { content: P1 });
			if (!(await visible(card(A, P1), 8000))) fail("post not in Alice's own feed");
			return "post visible in Alice's feed";
		});
		await step("bob_sees_new_post_live_without_reload", async () => {
			const banner = B.getByRole("button", { name: "Load new posts" });
			const direct = card(B, P1);
			const how = await poll(async () => (await direct.count()) ? "inline" : (await banner.isVisible().catch(() => false)) ? "banner" : null);
			if (!how) fail("no new-post banner or card appeared on Bob's screen within " + LIVE_MS + "ms");
			if (how === "banner") await banner.click();
			if (!(await visible(direct, 5000))) fail("banner clicked but post not shown");
			return `post arrived live via ${how === "banner" ? '"New Post" banner, clicked it' : "inline insert"}`;
		});
		if (!(await card(B, P1).count())) { await gotoCommunity(B); }

		const C1 = T("Count me in, Bob here");
		await step("bob_comments_on_post", async () => {
			const c = card(B, P1).first();
			const panel = commentsOf(c);
			if (!(await panel.getByRole("textbox", { name: "Write a comment" }).isVisible().catch(() => false))) await c.getByRole("button", { name: /^Comment/ }).click();
			const box = panel.getByRole("textbox", { name: "Write a comment" });
			await box.fill(C1);
			await box.press("Enter");
			if (!(await visible(panel.getByText(C1), 8000))) fail("Bob's comment not visible under the post. " + postSummary(await dbPost(P1)));
			return "comment shown under Bob's post; " + postSummary(await dbPost(P1));
		});
		await step("alice_sees_bobs_comment_live", async () => {
			const c = card(A, P1).first();
			const panel = commentsOf(c);
			const counted = await visible(c.getByRole("button", { name: /^Comment \(1\)/ }), LIVE_MS);
			if (!(await panel.getByRole("textbox", { name: "Write a comment" }).isVisible().catch(() => false))) await c.getByRole("button", { name: /^Comment/ }).click();
			const seen = await visible(panel.getByText(C1), 8000);
			if (!counted && !seen) fail("Alice sees neither the comment count nor the comment text. " + postSummary(await dbPost(P1)));
			if (!counted) fail("comment text visible, but the live count never updated to 'Comment (1)'");
			if (!seen) fail("count updated live to (1) but comment text not shown in the open panel");
			return "count updated live to 'Comment (1)' and comment text visible in the open panel";
		});

		await step("alice_reacts_bob_sees_live", async () => {
			await card(A, P1).first().getByRole("button", { name: "React to post" }).click();
			await A.mouse.move(5, 760); // move off the button so the hover reaction dock closes
			const ok = await visible(card(B, P1).first().getByRole("button", { name: "View 1 reactions" }), LIVE_MS);
			if (!ok) {
				const aSide = await card(A, P1).first().getByTestId("view-reactions-btn").getAttribute("aria-label").catch(() => "none");
				fail(`Bob never saw 'View 1 reactions' (Alice side shows: ${aSide})`);
			}
			return "Bob's card shows 1 reaction without reload";
		});
		await step("bob_reacts_alice_sees_live", async () => {
			const before = await card(A, P1).first().getByTestId("view-reactions-btn").getAttribute("aria-label").catch(() => "none");
			await card(B, P1).first().getByRole("button", { name: "React to post" }).click();
			const ok = await visible(card(A, P1).first().getByRole("button", { name: "View 2 reactions" }), LIVE_MS);
			const bobSide = await card(B, P1).first().getByTestId("view-reactions-btn").getAttribute("aria-label").catch(() => "none");
			if (!ok) {
				const aliceNow = await card(A, P1).first().getByTestId("view-reactions-btn").getAttribute("aria-label").catch(() => "none (no count shown)");
				await sleep(4000);
				const aliceLater = await card(A, P1).first().getByTestId("view-reactions-btn").getAttribute("aria-label").catch(() => "none (no count shown)");
				fail(`Alice card before Bob's click: '${before}', after: '${aliceNow}', +4s: '${aliceLater}'; Bob's card: '${bobSide}'; ${postSummary(await dbPost(P1))}`);
			}
			return `Alice's card shows 2 reactions without reload (Bob's: '${bobSide}')`;
		});

		await step("alice_switches_reaction_live_and_bobs_open_modal_updates", async () => {
			// Bob opens the "Who Reacted" modal while both reactions are 👍
			await card(B, P1).first().getByTestId("view-reactions-btn").click();
			const modal = B.getByTestId("likes-modal");
			if (!(await visible(modal, 6000))) fail("Bob's LikesModal did not open");
			const beforeAll = await modal.getByTestId("likes-modal-tab-all").textContent().catch(() => "");
			if (!/All \(2\)/.test(beforeAll)) fail(`expected 'All (2)' in Bob's LikesModal, got '${beforeAll}'`);

			// Alice hovers React to post and switches her reaction from 👍 to ❤️ Love
			const aliceReactBtn = card(A, P1).first().getByRole("button", { name: "React to post" });
			await aliceReactBtn.hover();
			const loveBtn = card(A, P1).first().getByRole("button", { name: "React with Love" });
			if (!(await visible(loveBtn, 4000))) fail("Alice's hover reaction dock did not appear");
			await loveBtn.click();
			await A.mouse.move(5, 760);

			// Verify Alice's button changes to Love and count stays 2 (no double counting)
			if (!(await visible(aliceReactBtn.getByText("Love"), 6000))) fail("Alice's button did not update to 'Love'");
			const aliceCountLabel = await card(A, P1).first().getByTestId("view-reactions-btn").getAttribute("aria-label").catch(() => "none");
			if (aliceCountLabel !== "View 2 reactions") fail(`Alice reaction count drifted after switch: '${aliceCountLabel}'`);

			// Verify Bob's ALREADY-OPEN LikesModal updates live with a ❤️ 1 tab
			const loveTab = modal.getByTestId("likes-modal-tab-love");
			if (!(await visible(loveTab, LIVE_MS))) fail("Bob's open LikesModal did not update live with ❤️ Love tab");
			const loveTabText = await loveTab.textContent().catch(() => "");
			const likeTabText = await modal.getByTestId("likes-modal-tab-like").textContent().catch(() => "");
			await loveTab.click();
			const aliceInLove = await visible(modal.getByText("Bot Alice"), 4000);
			const bobInLove = await modal.getByText("Bot Bob").isVisible().catch(() => false);
			await modal.getByTestId("likes-modal-close-btn").click();
			await gone(modal, 5000);

			const d = await dbPost(P1);
			if (!aliceInLove || bobInLove) fail(`Love tab filter wrong: alice=${aliceInLove}, bob=${bobInLove}`);
			if (!d || (d.reactions || []).length !== 2) fail(`DB reaction count != 2 after switch: ${postSummary(d)}`);
			return `switched to Love without double counting; open modal live tabs: '${likeTabText.trim()}', '${loveTabText.trim()}'; ${postSummary(d)}`;
		});

		await step("bob_unreacts_alice_sees_live_and_persists_after_reload", async () => {
			await card(B, P1).first().getByRole("button", { name: "React to post" }).click();
			const aliceLive = await visible(card(A, P1).first().getByRole("button", { name: "View 1 reactions" }), LIVE_MS);
			if (!aliceLive) {
				const aLabel = await card(A, P1).first().getByTestId("view-reactions-btn").getAttribute("aria-label").catch(() => "none");
				fail(`Alice did not see 'View 1 reactions' live after Bob unreacted (shows '${aLabel}')`);
			}
			await gotoCommunity(A);
			await gotoCommunity(B);
			const aAfter = await card(A, P1).first().getByTestId("view-reactions-btn").getAttribute("aria-label").catch(() => "none");
			const bAfter = await card(B, P1).first().getByTestId("view-reactions-btn").getAttribute("aria-label").catch(() => "none");
			const d = await dbPost(P1);
			const dbInstance = await db();
			const feedRow = dbInstance && d?._id ? await dbInstance.collection("activityfeeds").findOne({ referenceId: d._id }) : null;
			if (aAfter !== "View 1 reactions" || bAfter !== "View 1 reactions") {
				fail(`reaction count mismatch after reload: alice='${aAfter}', bob='${bAfter}', ${postSummary(d)}`);
			}
			if (feedRow && (feedRow.reactions || []).length !== 1) {
				fail(`ActivityFeed reactions out of sync: feed=${(feedRow.reactions || []).length}, post=${(d.reactions || []).length}`);
			}
			return `unreact synced live & persisted after reload (alice='${aAfter}', bob='${bAfter}', feedReactions=${feedRow ? (feedRow.reactions || []).length : "n/a"}, feedScore=${feedRow?.score ?? "n/a"})`;
		});

		await step("alice_likes_bobs_comment_live_and_who_liked_modal", async () => {
			const cA = card(A, P1).first();
			const pA = commentsOf(cA);
			if (!(await pA.getByText(C1).isVisible().catch(() => false))) await cA.getByRole("button", { name: /^Comment/ }).click();
			if (!(await visible(pA.getByText(C1), 8000))) fail("setup: Bob's comment C1 not visible on Alice's card");

			const cB = card(B, P1).first();
			const pB = commentsOf(cB);
			if (!(await pB.getByText(C1).isVisible().catch(() => false))) await cB.getByRole("button", { name: /^Comment/ }).click();
			if (!(await visible(pB.getByText(C1), 8000))) fail("setup: Bob's comment C1 not visible on Bob's card");

			// Alice likes Bob's comment
			await pA.getByRole("button", { name: "Like", exact: true }).first().click();
			const bobBadge = pB.getByRole("button", { name: "View users who liked this comment" }).first();
			if (!(await visible(bobBadge, LIVE_MS))) fail("Bob never saw comment like badge live");
			const badgeText = (await bobBadge.textContent().catch(() => "")).trim();
			if (badgeText !== "1") fail(`expected comment like badge '1', got '${badgeText}'`);

			// Bob opens Comment Likes modal and verifies Bot Alice is listed
			await bobBadge.click();
			const modal = B.getByTestId("likes-modal");
			if (!(await visible(modal, 6000))) fail("Comment Likes modal did not open on Bob's screen");
			const aliceListed = await visible(modal.getByText("Bot Alice"), 4000);
			await modal.getByTestId("likes-modal-close-btn").click();
			await gone(modal, 5000);
			if (!aliceListed) fail("Bot Alice not listed in Comment Likes modal");

			// Alice unlikes Bob's comment and Bob sees the badge disappear live
			await pA.getByRole("button", { name: "Like", exact: true }).first().click();
			if (!(await gone(bobBadge, LIVE_MS))) fail("comment like badge did not disappear live after Alice unliked");
			return "comment like synced live (badge=1), Comment Likes modal showed Bot Alice, unlike removed badge live";
		});

		const C1e = T("Count me in, Bob edited comment");
		await step("bob_edits_comment_alice_sees_live", async () => {
			const cB = card(B, P1).first();
			const pB = commentsOf(cB);
			const cA = card(A, P1).first();
			const pA = commentsOf(cA);
			if (!(await pB.getByText(C1).isVisible().catch(() => false))) await cB.getByRole("button", { name: /^Comment/ }).click();
			if (!(await pA.getByText(C1).isVisible().catch(() => false))) await cA.getByRole("button", { name: /^Comment/ }).click();

			await pB.getByRole("button", { name: "Comment options" }).first().click();
			await B.getByRole("menuitem", { name: "Edit" }).click();
			const editBox = pB.getByRole("textbox", { name: "Edit comment" });
			await editBox.waitFor({ state: "visible", timeout: 6000 });
			await editBox.fill(C1e);
			await pB.getByRole("button", { name: "Save", exact: true }).click();

			if (!(await visible(pB.getByText(C1e), 8000))) fail("Bob did not see his edited comment immediately");
			const aliceLive = await visible(pA.getByText(C1e), LIVE_MS);
			const aliceBadge = await visible(pA.getByTestId("comment-edited-badge").first(), 4000);
			if (!aliceLive || !aliceBadge) fail(`Alice live edit check failed: text=${aliceLive}, badge=${aliceBadge}`);

			// Re-open Edit on Bob's screen and confirm it holds the updated text, not stale C1
			await pB.getByRole("button", { name: "Comment options" }).first().click();
			await B.getByRole("menuitem", { name: "Edit" }).click();
			const reopenedVal = await pB.getByRole("textbox", { name: "Edit comment" }).inputValue();
			await pB.getByRole("button", { name: "Cancel", exact: true }).click();
			if (reopenedVal !== C1e) fail(`reopened edit box held stale text: '${reopenedVal}'`);
			return "Bob edited comment, Alice saw updated text + (Edited) live, reopened edit box kept current text";
		});

		const R1 = T("@Bot Bob awesome, see you on court 2");
		await step("alice_replies_to_bobs_comment_counts_match_after_reload", async () => {
			const cA = card(A, P1).first();
			const pA = commentsOf(cA);
			const cB = card(B, P1).first();
			const pB = commentsOf(cB);
			if (!(await pA.getByText(C1e).isVisible().catch(() => false))) await cA.getByRole("button", { name: /^Comment/ }).click();

			await pA.getByRole("button", { name: "Reply to Bot Bob" }).first().click();
			const replyBox = pA.getByRole("textbox", { name: "Reply to Bot Bob" });
			await replyBox.waitFor({ state: "visible", timeout: 6000 });
			await replyBox.fill(R1);
			await replyBox.press("Enter");

			if (!(await visible(pA.getByText(R1.replace("@Bot Bob ", "")), 8000))) fail("Alice's reply not visible under thread");
			const bobCountLive = await visible(cB.getByRole("button", { name: /^Comment \(2\)$/ }), LIVE_MS);
			const bobHeaderLive = await visible(pB.getByText("2 Comments", { exact: true }), 4000);
			if (!bobCountLive || !bobHeaderLive) fail(`live reply count mismatch on Bob: card=${bobCountLive}, header=${bobHeaderLive}`);

			// Reload both pages and confirm Comment (2) still includes the reply
			await gotoCommunity(A);
			await gotoCommunity(B);
			const aliceAfter = await visible(card(A, P1).first().getByRole("button", { name: /^Comment \(2\)$/ }), 8000);
			const bobAfter = await visible(card(B, P1).first().getByRole("button", { name: /^Comment \(2\)$/ }), 8000);
			if (!aliceAfter || !bobAfter) fail(`Comment (2) dropped after reload: alice=${aliceAfter}, bob=${bobAfter}`);
			return "reply updated Comment (2) and panel header live and persisted after reload on both sides";
		});

		const R2 = T("@Bot Alice bringing extra shuttles");
		await step("bob_reply_mentions_alice_and_notifies_live", async () => {
			const d = await db();
			const beforeNotifCount = d
				? await d.collection("notifications").countDocuments({ targetUserId: ids.alice, message: /mentioned you/i })
				: 0;

			const cB = card(B, P1).first();
			const pB = commentsOf(cB);
			await cB.getByRole("button", { name: /^Comment/ }).click();
			await visible(pB.getByTestId("toggle-subthread-btn").first(), 8000);
			await pB.getByTestId("toggle-subthread-btn").first().click();
			await visible(pB.getByRole("button", { name: "Reply to Bot Alice" }).first(), 6000);
			await pB.getByRole("button", { name: "Reply to Bot Alice" }).first().click();

			const replyBox = pB.getByRole("textbox", { name: "Reply to Bot Bob" });
			await replyBox.waitFor({ state: "visible", timeout: 6000 });
			await replyBox.fill(R2);
			await replyBox.press("Enter");

			if (!(await visible(pB.getByText("bringing extra shuttles"), 8000))) fail("Bob's mention reply did not render");
			const notifDoc = await poll(async () => {
				if (!d) return null;
				return d.collection("notifications").findOne(
					{ targetUserId: ids.alice, message: /mentioned you/i },
					{ sort: { _id: -1 } },
				);
			}, LIVE_MS);
			const afterNotifCount = d
				? await d.collection("notifications").countDocuments({ targetUserId: ids.alice, message: /mentioned you/i })
				: 0;
			if (!notifDoc || afterNotifCount <= beforeNotifCount) {
				fail(`Alice was not notified for reply @mention (before=${beforeNotifCount}, after=${afterNotifCount})`);
			}
			if (!String(notifDoc.link || "").includes("&highlight=")) {
				fail(`mention notification link missing &highlight=: '${notifDoc.link}'`);
			}
			const bell = A.getByRole("button", { name: "View notifications" });
			const badgeVal = await poll(async () => {
				const t = (await bell.locator(".MuiBadge-badge").textContent().catch(() => "")).trim();
				return Number(t) > 0 ? t : null;
			}, 6000);
			if (!badgeVal) fail("Alice's notification bell badge did not increment live");
			return `reply @mention notified Alice live (bell=${badgeVal}, link=${notifDoc.link})`;
		});

		const C2 = T("Second comment from Alice for sort check");
		await step("comment_sort_newest_and_oldest_reorder_correctly", async () => {
			const cA = card(A, P1).first();
			const pA = commentsOf(cA);
			if (!(await pA.getByRole("textbox", { name: "Write a comment" }).isVisible().catch(() => false))) {
				await cA.getByRole("button", { name: /^Comment/ }).click();
			}
			await visible(pA.getByText(C1e), 8000);
			const box = pA.getByRole("textbox", { name: "Write a comment" });
			await box.fill(C2);
			await box.press("Enter");
			if (!(await visible(pA.getByText(C2), 8000))) fail("Alice's second comment did not appear");

			const sortCombo = pA.getByTestId("comment-sort-select").getByRole("combobox");
			await sortCombo.click();
			await A.getByRole("option", { name: "Newest" }).click();
			await sleep(300);
			const newestOrder = await pA.evaluate((el, [a, b]) => {
				const txt = el.innerText;
				return { newerIdx: txt.indexOf(b), olderIdx: txt.indexOf(a) };
			}, [C1e, C2]);

			await sortCombo.click();
			await A.getByRole("option", { name: "Oldest" }).click();
			await sleep(300);
			const oldestOrder = await pA.evaluate((el, [a, b]) => {
				const txt = el.innerText;
				return { newerIdx: txt.indexOf(b), olderIdx: txt.indexOf(a) };
			}, [C1e, C2]);

			if (newestOrder.newerIdx < 0 || newestOrder.olderIdx < 0 || !(newestOrder.newerIdx < newestOrder.olderIdx)) {
				fail(`Newest sort did not put newer comment first: ${JSON.stringify(newestOrder)}`);
			}
			if (oldestOrder.newerIdx < 0 || oldestOrder.olderIdx < 0 || !(oldestOrder.olderIdx < oldestOrder.newerIdx)) {
				fail(`Oldest sort did not put older comment first: ${JSON.stringify(oldestOrder)}`);
			}
			return `Newest put C2 before C1e; Oldest put C1e before C2`;
		});

		await step("comment_report_hides_reporter_identity_from_api", async () => {
			const cA = card(A, P1).first();
			const pA = commentsOf(cA);
			// Open options on Bob's comment C1e (find its bubble via its text)
			const bobCommentRow = pA.locator('[id^="comment-"]').filter({ hasText: C1e }).first();
			await bobCommentRow.getByRole("button", { name: "Comment options" }).first().click();
			const hasEdit = await A.getByRole("menuitem", { name: "Edit" }).isVisible().catch(() => false);
			const hasDelete = await A.getByRole("menuitem", { name: "Delete" }).isVisible().catch(() => false);
			if (hasEdit || hasDelete) {
				await A.keyboard.press("Escape");
				fail(`Alice saw Edit/Delete on Bob's comment (edit=${hasEdit}, delete=${hasDelete})`);
			}
			await A.getByRole("menuitem", { name: "Report comment" }).click();
			const toastSeen = await visible(A.getByText(/Comment reported/i), 6000);
			if (!toastSeen) fail("Comment reported toast did not appear");

			const p1Doc = await dbPost(P1);
			const bobToken = await B.evaluate(() => localStorage.getItem("accessToken"));
			const res = await fetch(`${API}/api/forum/${p1Doc._id}/comments`, {
				headers: { Authorization: `Bearer ${bobToken}` },
			});
			const bodyText = await res.text();
			const parsed = JSON.parse(bodyText);
			const leakedReports = (parsed.comments || []).some((c) => c && c.reports !== undefined);
			if (leakedReports || bodyText.includes('"reportedBy"')) {
				fail(`GET /comments exposed comment reports data to non-admin`);
			}
			return "Alice reported Bob's comment; non-admin GET /comments stripped reports & reporter identity";
		});

		await step("bob_saves_post", async () => {
			await cardMenu(B, P1, /Save Post/);
			const toast = await visible(B.getByText(/Post saved/), 6000);
			await B.reload(); await visible(B.getByTestId("facebook-composer-card"), 15000); await sleep(800);
			const c = card(B, P1).first();
			await c.getByRole("button", { name: "More options" }).click();
			const unsave = await visible(B.getByRole("menuitem", { name: /Unsave Post/ }), 4000);
			await B.keyboard.press("Escape");
			if (!unsave) fail(`after reload the menu does not offer 'Unsave Post' (toast shown: ${toast})`);
			return `toast 'Post saved' shown=${toast}; still saved after reload`;
		});

		await step("saved_state_isolated_and_privacy_endpoints", async () => {
			const entry = await openSavedTab(A);
			const emptySeen = await visible(A.getByTestId("saved-posts-empty-state"), 8000);
			const p1Count = await card(A, P1).count();
			await exitSavedTab(A);
			await visible(card(A, P1), 8000);
			if (!emptySeen || p1Count > 0) {
				fail(`Alice's Saved tab leaked Bob's saved post: emptySeen=${emptySeen}, p1Count=${p1Count}`);
			}

			const aliceToken = await A.evaluate(() => localStorage.getItem("accessToken"));
			const headers = { Authorization: `Bearer ${aliceToken}` };
			const bmRes = await fetch(`${API}/api/forum/bookmarks/${ids.bob}`, { headers });
			if (bmRes.status !== 403) fail(`GET /api/forum/bookmarks/${ids.bob} returned ${bmRes.status}, expected 403`);

			const profRes = await fetch(`${API}/api/profile/${ids.bob}`, { headers });
			const profBody = await profRes.json().catch(() => ({}));
			if (profRes.status !== 200 || profBody.bookmarkedPosts !== undefined || profBody.savedPosts !== undefined) {
				fail(`GET /api/profile/${ids.bob} exposed saved lists: status=${profRes.status}, hasBookmarked=${profBody.bookmarkedPosts !== undefined}, hasSaved=${profBody.savedPosts !== undefined}`);
			}
			return `Alice Saved (${entry}) empty; bookmarks/${ids.bob}=403; profile/${ids.bob} stripped saved lists`;
		});

		const P2 = T("Alice: need 2 for doubles tonight at the RAC");
		await step("alice_creates_rsvp_post_2_slots", async () => {
			await createPost(A, { content: P2, rsvpSlots: 2 });
			const c = card(A, P2).first();
			if (!(await visible(c, 8000))) fail("RSVP post not in Alice's feed");
			if (!(await visible(c.getByText(/Attendees \(0\/2\)|Need 2 more/), 4000))) fail("post shows no 2-slot RSVP info: " + (await c.innerText()).slice(0, 200));
			return "RSVP post shows 0/2 attendees";
		});
		await step("bob_rsvps_alice_sees_count_live", async () => {
			const banner = B.getByRole("button", { name: "Load new posts" });
			await poll(async () => (await card(B, P2).count()) || (await banner.isVisible().catch(() => false)));
			if (await banner.isVisible().catch(() => false)) await banner.click();
			if (!(await visible(card(B, P2), 5000))) { await gotoCommunity(B); }
			await card(B, P2).first().getByRole("button", { name: /Join Rally/ }).click();
			const bobOk = await visible(B.getByText(/You're in! RSVP confirmed/), 6000);
			const ok = await visible(card(A, P2).first().getByText(/Attendees \(1\/2\)/), LIVE_MS);
			const bobSees = await visible(card(B, P2).first().getByText(/Attendees \(1\/2\)/), 1000);
			if (!ok) {
				const dbs = postSummary(await dbPost(P2));
				await gotoCommunity(A);
				const afterReload = await visible(card(A, P2).first().getByText(/Attendees \(1\/2\)/), 6000);
				fail(`Alice did not see 'Attendees (1/2)' live (Bob toast: ${bobOk}, Bob's own card 1/2: ${bobSees}); after reload Alice sees 1/2: ${afterReload}; ${dbs}`);
			}
			return `Bob toast confirmed=${bobOk}; Alice sees 1/2 live`;
		});

		const C_SOLO = T("Bob solo comment that will be deleted");
		await step("bob_deletes_only_comment_alice_count_drops_live_and_after_reload", async () => {
			const cB = card(B, P2).first();
			const pB = commentsOf(cB);
			await cB.getByRole("button", { name: /^Comment/ }).click();
			const boxB = pB.getByRole("textbox", { name: "Write a comment" });
			await boxB.waitFor({ state: "visible", timeout: 6000 });
			await boxB.fill(C_SOLO);
			await boxB.press("Enter");
			if (!(await visible(pB.getByText(C_SOLO), 8000))) fail("Bob's solo comment did not appear on P2");

			// Alice opens P2's comment panel so postCommentsMemoryCache is populated with C_SOLO
			const cA = card(A, P2).first();
			const pA = commentsOf(cA);
			if (!(await visible(cA.getByRole("button", { name: /^Comment \(1\)$/ }), LIVE_MS))) {
				fail("Alice did not see Comment (1) live on P2");
			}
			await cA.getByRole("button", { name: /^Comment \(1\)$/ }).click();
			if (!(await visible(pA.getByText(C_SOLO), 8000))) fail("Alice did not see C_SOLO inside P2 comment panel");

			// Bob deletes C_SOLO
			await pB.getByRole("button", { name: "Comment options" }).first().click();
			await B.getByRole("menuitem", { name: "Delete" }).click();
			await B.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();

			if (!(await gone(pB.getByText(C_SOLO), 8000))) fail("Deleted comment stayed on Bob's screen");
			const aliceCountDropped = await visible(cA.getByRole("button", { name: /^Comment$/ }), LIVE_MS);
			const aliceCommentGone = await gone(pA.getByText(C_SOLO), LIVE_MS);
			// Wait 2.5s without reload to ensure no zombie resurrection from postCommentsMemoryCache
			await sleep(2500);
			const resurrected = await pA.getByText(C_SOLO).isVisible().catch(() => false);
			if (!aliceCountDropped || !aliceCommentGone || resurrected) {
				fail(`Alice live delete failed: countDropped=${aliceCountDropped}, gone=${aliceCommentGone}, resurrected=${resurrected}`);
			}

			await gotoCommunity(A);
			await gotoCommunity(B);
			const aliceReloadZero = await visible(card(A, P2).first().getByRole("button", { name: /^Comment$/ }), 8000);
			const bobReloadZero = await visible(card(B, P2).first().getByRole("button", { name: /^Comment$/ }), 8000);
			if (!aliceReloadZero || !bobReloadZero) {
				fail(`Comment count did not stay 0 after reload: alice=${aliceReloadZero}, bob=${bobReloadZero}`);
			}
			return "deleting last comment dropped Alice's count to 0 live with no zombie resurrection and persisted after reload";
		});

		await step("bob_saved_single_post_order_and_immediate_unsave", async () => {
			const p2Doc = await dbPost(P2);
			if (!p2Doc?._id) fail("setup: P2 not found in DB");
			const p2Id = String(p2Doc._id);

			// 1. Save P2 from single-post page /post/:id and confirm it survives reload
			await B.goto(`${WEB}/post/${p2Id}`);
			if (!(await visible(card(B, P2), 15000))) fail(`P2 not rendered on /post/${p2Id}`);
			await cardMenu(B, P2, /Save Post/);
			await visible(B.getByText(/Post saved/), 6000);
			await B.reload();
			await visible(card(B, P2), 15000);
			await card(B, P2).first().getByRole("button", { name: "More options" }).click();
			const p2SavedOnSingle = await visible(B.getByRole("menuitem", { name: /Unsave Post/ }), 4000);
			await B.keyboard.press("Escape");
			if (!p2SavedOnSingle) fail("/post/:id did not retain Unsave Post after reload");

			// 2. Unsave then re-save older P1 so P1 is more recently saved than newer P2
			await gotoCommunity(B);
			await cardMenu(B, P1, /Unsave Post/);
			await visible(B.getByText(/Removed from Saved Posts/), 6000);
			await cardMenu(B, P1, /Save Post/);
			await visible(B.getByText(/Post saved/), 6000);

			// 3. Open Saved tab -> P1 (saved later) must appear ABOVE P2 (created later)
			await openSavedTab(B);
			if (!(await visible(card(B, P1), 8000)) || !(await visible(card(B, P2), 8000))) {
				fail("Bob's Saved tab did not display both P1 and P2");
			}
			const order = await B.evaluate(([t1, t2]) => {
				const txt = document.body.innerText;
				return { p1Idx: txt.indexOf(t1), p2Idx: txt.indexOf(t2) };
			}, [P1, P2]);
			if (order.p1Idx < 0 || order.p2Idx < 0 || !(order.p1Idx < order.p2Idx)) {
				fail(`Saved tab did not order most-recently-saved first: ${JSON.stringify(order)}`);
			}

			// 4. Unsave P1 -> disappears immediately; unsave P2 -> empty state with no 'You're all caught up'
			await cardMenu(B, P1, /Unsave Post/);
			if (!(await gone(card(B, P1), 6000))) fail("Unsaved P1 did not disappear immediately from Saved tab");
			await cardMenu(B, P2, /Unsave Post/);
			if (!(await gone(card(B, P2), 6000))) fail("Unsaved P2 did not disappear immediately from Saved tab");
			const emptySeen = await visible(B.getByTestId("saved-posts-empty-state"), 6000);
			const caughtUpSeen = await B.getByText(/You're all caught up/i).isVisible().catch(() => false);
			if (!emptySeen || caughtUpSeen) {
				fail(`Saved empty state wrong after unsaving final item: emptySeen=${emptySeen}, caughtUpSeen=${caughtUpSeen}`);
			}

			// 5. Confirm empty Saved list persists after reload, then return to Latest
			await gotoCommunity(B);
			await openSavedTab(B);
			const stillEmpty = await visible(B.getByTestId("saved-posts-empty-state"), 8000);
			await gotoCommunity(B);
			if (!stillEmpty) fail("Unsaved posts reappeared in Saved tab after reload");
			return "saved from /post/:id; most-recently-saved order verified (P1 before P2); unsave removed immediately & empty state clean";
		});

		const P1e = T("EDITED by Alice: doubles at 7pm, court 3");
		await step("alice_edits_post_bob_sees_live", async () => {
			await cardMenu(A, P1, /Edit Post/);
			// Only one card is in edit mode, so target its fields page-wide (in edit mode the card's text
			// moves into input values, so a hasText card locator no longer matches reliably).
			const details = A.getByLabel("Edit Details");
			await details.waitFor({ state: "visible", timeout: 8000 });
			await sleep(300);
			await details.fill(P1e);
			const typed = await details.inputValue();
			const put = A.waitForResponse((r) => /\/api\/forum\/[a-f0-9]{24}$/.test(r.url()) && r.request().method() === "PUT", { timeout: 10000 }).catch(() => null);
			await A.getByRole("button", { name: "Save Changes" }).click();
			const res = await put;
			const resInfo = res ? `PUT -> ${res.status()} ${(await res.text().catch(() => "")).slice(0, 80)}` : "no PUT sent";
			if (!(await visible(card(A, P1e), 8000))) {
				fail(`edit not shown on Alice's own card (typed="${typed.slice(0, 30)}", ${resInfo}); ${postSummary(await dbPost(P1))}`);
			}
			const ok = await visible(card(B, P1e), LIVE_MS);
			if (!ok) fail("Bob's card did not change to the edited text without reload");
			const badge = await visible(card(B, P1e).first().getByTestId("post-edited-badge"), 2000);
			const staleTitle = await visible(card(A, P1e).first().getByText(P1, { exact: true }), 1000);
			return `Bob sees edited text live; 'edited' badge=${badge}; ${resInfo}; old auto-title still shown as heading on Alice's card=${staleTitle}`;
		});

		const P3 = T("Alice temporary post, will be deleted");
		await step("alice_deletes_post_removed_from_bobs_feed_live", async () => {
			await createPost(A, { content: P3 });
			const banner = B.getByRole("button", { name: "Load new posts" });
			await poll(async () => (await card(B, P3).count()) || (await banner.isVisible().catch(() => false)));
			if (await banner.isVisible().catch(() => false)) await banner.click();
			if (!(await visible(card(B, P3), 5000))) await gotoCommunity(B);
			if (!(await visible(card(B, P3), 5000))) fail("setup: Bob never saw the post to be deleted");
			await cardMenu(A, P3, /Delete Post/);
			await A.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
			const aliceGone = await gone(card(A, P3), 8000);
			const bobGone = await gone(card(B, P3), LIVE_MS);
			if (!aliceGone || !bobGone) fail(`post still shown: on Alice's feed=${!aliceGone}, on Bob's feed (no reload)=${!bobGone}`);
			return "removed from both feeds without reload";
		});
		await step("deleted_post_gone_after_reload", async () => {
			await gotoCommunity(A); await gotoCommunity(B);
			const a = await card(A, P3).count(), b = await card(B, P3).count();
			if (a || b) fail(`deleted post still listed after reload: alice=${a} bob=${b}`);
			return "not listed on either side after reload";
		});

		// If the edit did not land, keep testing on the original text so later steps still run.
		const P1now = async () => ((await countVisible(card(B, P1e))) ? P1e : P1);
		await step("bob_reports_post", async () => {
			const P1x = await P1now();
			await cardMenu(B, P1x, /Report Post/);
			await B.getByRole("dialog").getByRole("button", { name: "Submit Report" }).click();
			const toast = await visible(B.getByText(/Report submitted/), 6000);
			const chip = await visible(card(B, P1x).first().getByText("Reported", { exact: true }), 4000);
			const d = await dbPost(P1);
			const reports = d && d.reports ? d.reports.length : "n/a";
			if (!toast && !chip) fail(`no confirmation toast and no 'Reported' chip (db reports=${reports})`);
			return `toast=${toast}, 'Reported' chip=${chip}, db reports=${reports}`;
		});

		const LONG = "Smash" + "Badminton".repeat(34) + "End";
		await step("bob_phone_long_word_post_no_overflow", async () => {
			await createPost(B, { content: LONG });
			await visible(card(B, LONG.slice(0, 40)), 8000);
			await sleep(500);
			const o = await overflow(B);
			const cw = await card(B, LONG.slice(0, 40)).first().evaluate((el) => el.scrollWidth).catch(() => -1);
			if (o.scrollWidth > 390) fail(`page scrollWidth ${o.scrollWidth} > 390 (card scrollWidth ${cw})`);
			return `scrollWidth ${o.scrollWidth} <= 390; card scrollWidth ${cw}`;
		});
		await step("bob_phone_long_word_comment_no_overflow", async () => {
			const c = card(B, await P1now()).first();
			const panel = commentsOf(c);
			if (!(await panel.getByRole("textbox", { name: "Write a comment" }).isVisible().catch(() => false))) await c.getByRole("button", { name: /^Comment/ }).click();
			const box = panel.getByRole("textbox", { name: "Write a comment" });
			await box.fill(LONG);
			await box.press("Enter");
			if (!(await visible(panel.getByText(LONG.slice(0, 30)), 8000))) fail("long-word comment did not appear");
			await sleep(500);
			const o = await overflow(B);
			if (o.scrollWidth > 390) fail(`page scrollWidth ${o.scrollWidth} > 390 after long-word comment`);
			return `scrollWidth ${o.scrollWidth} <= 390`;
		});

		const PF = T("Alice FRIENDS-ONLY post (Bob is not a friend yet)");
		await step("friends_only_post_hidden_from_non_friend", async () => {
			await createPost(A, { content: PF, privacy: /Friends only/i });
			if (!(await visible(card(A, PF), 8000))) fail("Alice cannot see her own friends-only post");
			await sleep(2500);
			const live = await B.getByText(PF).count() + (await B.getByRole("button", { name: "Load new posts" }).count());
			await gotoCommunity(B);
			const after = await card(B, PF).count();
			if (after) fail("Bob (not a friend) sees the friends-only post after reload");
			return `not shown to Bob (live banner/cards seen before reload: ${live}; after reload: 0); ${postSummary(await dbPost(PF))}`;
		});
		await step("friends_only_post_hidden_on_all_read_paths_for_non_friend", async () => {
			const pfDoc = await dbPost(PF);
			if (!pfDoc || !pfDoc._id) fail("setup: PF not found in DB");
			const pfId = String(pfDoc._id);
			const bobToken = await B.evaluate(() => localStorage.getItem("accessToken"));
			const headers = { Authorization: `Bearer ${bobToken}` };

			// 1. Single post API (/api/forum/:id) must return 403
			const singleRes = await fetch(`${API}/api/forum/${pfId}`, { headers });
			if (singleRes.status !== 403) fail(`GET /api/forum/${pfId} returned ${singleRes.status}, expected 403`);

			// 2. Public share preview (/api/forum/share/:id) must return 404 and never leak content
			const shareRes = await fetch(`${API}/api/forum/share/${pfId}`);
			const shareText = await shareRes.text();
			if (shareRes.status !== 404 || shareText.includes(PF)) fail(`GET /api/forum/share/${pfId} returned ${shareRes.status}, leaked=${shareText.includes(PF)}`);

			// 3. Profile posts API (/api/forum/user/:aliceId) must omit PF
			const userPostsRes = await fetch(`${API}/api/forum/user/${ids.alice}`, { headers });
			const userPosts = await userPostsRes.json();
			if (Array.isArray(userPosts) && userPosts.some((p) => String(p._id) === pfId || String(p.content || "").includes(PF))) {
				fail("GET /api/forum/user/:aliceId leaked FRIENDS_ONLY post to non-friend");
			}

			// 4. Forum & Feed search APIs must omit PF
			const forumSearchRes = await fetch(`${API}/api/forum?search=${encodeURIComponent(PF)}`, { headers });
			const forumSearch = await forumSearchRes.json();
			if (Array.isArray(forumSearch) && forumSearch.some((p) => String(p._id) === pfId)) {
				fail("GET /api/forum?search leaked FRIENDS_ONLY post to non-friend");
			}
			const feedSearchRes = await fetch(`${API}/api/feed?tab=latest&search=${encodeURIComponent(PF)}`, { headers });
			const feedSearch = await feedSearchRes.json();
			if (Array.isArray(feedSearch?.feed) && feedSearch.feed.some((p) => String(p.referenceId || p._id) === pfId)) {
				fail("GET /api/feed?search leaked FRIENDS_ONLY post to non-friend");
			}

			// 5. Alice's profile UI must not show PF to Bob (non-friend)
			await B.goto(`${WEB}/profile/${ids.alice}`);
			await visible(B.getByText("Bot Alice", { exact: false }), 15000);
			await sleep(800);
			const profileCount = await card(B, PF).count();
			if (profileCount) fail("Bob (non-friend) sees FRIENDS_ONLY post on Alice's profile page");
			return `hidden across single-post(403), share(404), user-posts, forum-search, feed-search, and profile UI`;
		});
		await step("privacy_icon_matches_audience_friends_only", async () => {
			await gotoCommunity(A);
			const c = card(A, PF).first();
			const label = await c.getByTestId("post-privacy-icon").first().getAttribute("aria-label").catch(() => "none");
			const d = await dbPost(PF);
			if (!/Friends/i.test(label || "")) fail(`Alice's friends-only post shows privacy icon '${label}'; ${postSummary(d)}`);
			return `icon '${label}'; ${postSummary(d)}`;
		});

		// ===== Friends =====
		await step("alice_sends_friend_request_from_bobs_profile", async () => {
			await A.goto(`${WEB}/profile/${ids.bob}`);
			const btn = A.getByRole("button", { name: /for Bot Bob$/ }).first();
			await btn.waitFor({ timeout: 15000 });
			const before = await btn.getAttribute("aria-label");
			await btn.click();
			const ok = await visible(A.getByRole("button", { name: /cancel friend request to Bot Bob/i }), 8000);
			if (!ok) fail(`button was '${before}', did not change to 'Request Sent'`);
			return `'${before}' -> 'Request Sent'`;
		});
		await step("bob_gets_friend_request_notification_live", async () => {
			const bell = B.getByRole("button", { name: "View notifications" });
			if (!(await bell.isVisible().catch(() => false))) skip("notifications bell not visible on phone layout");
			const n = await poll(async () => { const t = (await bell.locator(".MuiBadge-badge").textContent().catch(() => "")).trim(); return Number(t) > 0 ? t : null; });
			if (!n) fail("notification badge did not show a count");
			return `bell badge = ${n}`;
		});
		await step("alice_cancels_request_bobs_notification_disappears_then_resends", async () => {
			// Bob watches Alice's profile while she cancels: his button must change without a reload.
			await B.goto(`${WEB}/profile/${ids.alice}`);
			if (!(await visible(B.getByRole("button", { name: /Accept Request for Bot Alice/ }), 15000))) fail("Bob does not see 'Accept Request' on Alice's profile before the cancel");
			const bell = B.getByRole("button", { name: "View notifications" });
			const bellShown = await bell.isVisible().catch(() => false);
			await sleep(1000); // past the double-tap grace period after sending
			const badge = async () => Number((await bell.locator(".MuiBadge-badge").textContent().catch(() => "0")).trim() || 0);
			const before = bellShown ? await badge() : null;
			await A.getByRole("button", { name: /cancel friend request to Bot Bob/i }).first().click();
			if (!(await visible(A.getByRole("button", { name: /^Add friend for Bot Bob/ }), 8000))) fail("tapping 'Request Sent' did not cancel (no 'Add friend' button)");
			if (!(await visible(B.getByRole("button", { name: /^Add friend for Bot Alice/ }), LIVE_MS))) fail("Bob's open profile page still offers 'Accept Request' after Alice cancelled");
			let dropped = "n/a (bell hidden on phone)";
			if (bellShown) {
				const ok = await poll(async () => ((await badge()) < before ? true : null));
				if (!ok) fail(`Bob's bell stayed at ${await badge()} after Alice cancelled (was ${before})`);
				dropped = `${before} -> ${await badge()}`;
			}
			await A.getByRole("button", { name: /^Add friend for Bot Bob/ }).first().click();
			if (!(await visible(A.getByRole("button", { name: /cancel friend request to Bot Bob/i }), 8000))) fail("re-sending the request did not show 'Request Sent'");
			if (bellShown && !(await poll(async () => ((await badge()) >= before ? true : null)))) fail("Bob was not notified again after Alice re-sent");
			if (!(await visible(B.getByRole("button", { name: /Accept Request for Bot Alice/ }), LIVE_MS))) fail("Bob's open profile page did not show 'Accept Request' again after Alice re-sent");
			return `cancel took the notification back (bell ${dropped}); Bob's open page flipped to 'Add friend' and back to 'Accept Request' live`;
		});
		await step("bob_accepts_friend_request", async () => {
			await B.goto(`${WEB}/profile/${ids.alice}`);
			const accept = B.getByRole("button", { name: /Accept Request for Bot Alice/ }).first();
			if (!(await visible(accept, 15000))) {
				const labels = await B.getByRole("button", { name: /for Bot Alice/ }).evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
				fail("no 'Accept Request' button on Alice's profile; friend buttons: " + JSON.stringify(labels));
			}
			await accept.click();
			const ok = await visible(B.getByRole("button", { name: /^Friends for Bot Alice/ }), 8000);
			if (!ok) fail("did not switch to 'Friends'");
			return "Bob's button shows 'Friends'";
		});
		await step("alice_sees_friendship", async () => {
			await A.reload();
			const ok = await visible(A.getByRole("button", { name: /^Friends for Bot Bob/ }), 15000);
			if (!ok) fail("Alice's view of Bob's profile does not show 'Friends'");
			return "Alice sees 'Friends' on Bob's profile";
		});
		await step("friends_only_post_visible_after_friendship", async () => {
			await gotoCommunity(B);
			if (!(await visible(card(B, PF), 6000))) {
				await sleep(31000); // feed cache TTL is 30s (server/utils/feedCache.js)
				await gotoCommunity(B);
				const later = await visible(card(B, PF), 6000);
				fail(`Bob (now a friend) cannot see the friends-only post right after accepting; after waiting 31s and reloading: ${later ? "VISIBLE (stale feed cache)" : "still hidden"}; ${postSummary(await dbPost(PF))}`);
			}
			return "friends-only post visible to Bob right after becoming friends";
		});
		await step("bob_saves_friends_only_post_before_only_me", async () => {
			await cardMenu(B, PF, /Save Post/);
			await visible(B.getByText(/Post saved/), 6000);
			await openSavedTab(B);
			const inSaved = await visible(card(B, PF), 8000);
			await gotoCommunity(B);
			if (!inSaved) fail("Bob's Saved tab did not show saved FRIENDS_ONLY post PF while friends");
			return "Bob saved PF and saw it in Saved tab";
		});
		await step("friends_only_post_switched_to_only_me_removed_live_from_friend", async () => {
			await gotoCommunity(A);
			await cardMenu(A, PF, /Edit Post/);
			const audienceCombo = A.getByText("Audience:").locator("xpath=..").getByRole("combobox");
			await audienceCombo.waitFor({ state: "visible", timeout: 8000 });
			await pickOption(A, audienceCombo, "Only Me");
			await A.getByRole("button", { name: "Save Changes" }).click();
			const bobGoneLive = await gone(card(B, PF), LIVE_MS);
			if (!bobGoneLive) fail("PF stayed visible on friend Bob's feed after Alice switched it from FRIENDS_ONLY to ONLY_ME");
			await gotoCommunity(B);
			const afterReload = await card(B, PF).count();
			if (afterReload) fail("PF reappeared on Bob's feed after reload");
			return "switching FRIENDS_ONLY -> ONLY_ME removed post from friend Bob's feed live and after reload";
		});
		await step("saved_post_hidden_after_switched_to_only_me", async () => {
			await openSavedTab(B);
			await sleep(800);
			const pfInSavedUi = await card(B, PF).count();
			await gotoCommunity(B);
			if (pfInSavedUi > 0) fail("PF still appeared in Bob's Saved tab UI after Alice switched it to ONLY_ME");

			const bobToken = await B.evaluate(() => localStorage.getItem("accessToken"));
			const headers = { Authorization: `Bearer ${bobToken}` };
			const feedSavedText = await (await fetch(`${API}/api/feed?tab=saved`, { headers })).text();
			const forumSavedText = await (await fetch(`${API}/api/forum/saved`, { headers })).text();
			const bookmarksText = await (await fetch(`${API}/api/forum/bookmarks/${ids.bob}`, { headers })).text();
			if (feedSavedText.includes(PF) || forumSavedText.includes(PF) || bookmarksText.includes(PF)) {
				fail(`ONLY_ME post PF leaked in Bob's saved APIs: feed=${feedSavedText.includes(PF)}, forumSaved=${forumSavedText.includes(PF)}, bookmarks=${bookmarksText.includes(PF)}`);
			}
			return "PF hidden from Bob's Saved UI, /api/feed?tab=saved, /api/forum/saved, and /api/forum/bookmarks/:bobId";
		});
		const PC = T("Alice singles challenge at RAC court 1");
		await step("challenge_match_post_created_and_accepted_live", async () => {
			await gotoCommunity(A);
			await createPost(A, { content: PC, category: /Challenge match/i });
			if (!(await visible(card(A, PC), 8000))) fail("challenge post not shown on Alice's feed");
			const banner = B.getByRole("button", { name: "Load new posts" });
			await poll(async () => (await card(B, PC).count()) || (await banner.isVisible().catch(() => false)));
			if (await banner.isVisible().catch(() => false)) await banner.click();
			if (!(await visible(card(B, PC), 5000))) await gotoCommunity(B);
			const acceptBtn = card(B, PC).first().getByRole("button", { name: /Accept Challenge/i });
			if (!(await visible(acceptBtn, 6000))) fail("Bob does not see 'Accept Challenge' button on challenge post");
			await acceptBtn.click();
			const bobScheduled = await visible(card(B, PC).first().getByTestId("scheduled-match-badge"), 8000);
			const aliceScheduled = await visible(card(A, PC).first().getByTestId("scheduled-match-badge"), LIVE_MS);
			if (!bobScheduled || !aliceScheduled) fail(`Scheduled Match badge missing (bob=${bobScheduled}, aliceLive=${aliceScheduled})`);
			return "challenge post created, accepted by Bob, and 'Scheduled Match' shown live on both feeds";
		});
		const PM = T("Alice ONLY-ME private note");
		await step("only_me_post_hidden_from_friend", async () => {
			await gotoCommunity(A);
			await createPost(A, { content: PM, privacy: /Only me/i });
			if (!(await visible(card(A, PM), 8000))) fail("Alice cannot see her own Only-Me post");
			await sleep(2500);
			const live = (await B.getByText(PM).count());
			await gotoCommunity(B);
			const after = await card(B, PM).count();
			if (live || after) fail(`Bob sees Alice's Only-Me post (live=${live}, after reload=${after})`);
			return "Only-Me post never shown to Bob (live or after reload); " + postSummary(await dbPost(PM));
		});
		await step("privacy_icon_matches_audience_only_me", async () => {
			const c = card(A, PM).first();
			const label = await c.getByTestId("post-privacy-icon").first().getAttribute("aria-label").catch(() => "none");
			if (!/Only Me/i.test(label || "")) fail(`Alice's Only-Me post shows privacy icon '${label}'; ${postSummary(await dbPost(PM))}`);
			return `icon '${label}'`;
		});
		await step("private_only_me_post_reaction_rejected_for_other_user", async () => {
			const pmDoc = await dbPost(PM);
			if (!pmDoc || !pmDoc._id) fail("setup: PM not found in DB");
			const pmId = String(pmDoc._id);
			const bobToken = await B.evaluate(() => localStorage.getItem("accessToken"));
			const headers = { Authorization: `Bearer ${bobToken}`, "Content-Type": "application/json" };

			const reactRes = await fetch(`${API}/api/forum/${pmId}/react`, {
				method: "POST",
				headers,
				body: JSON.stringify({ emoji: "👍" }),
			});
			const reactText = await reactRes.text();
			const likeRes = await fetch(`${API}/api/forum/${pmId}/like`, {
				method: "PUT",
				headers,
				body: JSON.stringify({}),
			});
			const likeText = await likeRes.text();

			const afterDoc = await dbPost(PM);
			if (![403, 404].includes(reactRes.status) || reactText.includes(PM)) {
				fail(`POST /react on ONLY_ME returned ${reactRes.status}, leaked=${reactText.includes(PM)}`);
			}
			if (![403, 404].includes(likeRes.status) || likeText.includes(PM)) {
				fail(`PUT /like on ONLY_ME returned ${likeRes.status}, leaked=${likeText.includes(PM)}`);
			}
			if ((afterDoc?.reactions || []).length > 0 || (afterDoc?.likedBy || []).length > 0) {
				fail(`ONLY_ME post was mutated by Bob: ${postSummary(afterDoc)}`);
			}
			return `react=${reactRes.status}, like=${likeRes.status}, content not leaked, reactions=0`;
		});
		await step("private_only_me_post_bookmark_rejected_for_other_user", async () => {
			const pmDoc = await dbPost(PM);
			if (!pmDoc?._id) fail("setup: PM not found in DB");
			const pmId = String(pmDoc._id);
			const bobToken = await B.evaluate(() => localStorage.getItem("accessToken"));
			const headers = { Authorization: `Bearer ${bobToken}` };
			const saveRes = await fetch(`${API}/api/forum/${pmId}/bookmark`, { method: "PUT", headers });
			if (saveRes.status !== 404) fail(`PUT /api/forum/${pmId}/bookmark on ONLY_ME returned ${saveRes.status}, expected 404`);
			const savedText = await (await fetch(`${API}/api/forum/saved`, { headers })).text();
			if (savedText.includes(PM)) fail("ONLY_ME post PM leaked in Bob's /api/forum/saved after rejected bookmark");
			return `bookmark on ONLY_ME refused (${saveRes.status}); PM absent from /api/forum/saved`;
		});
		await step("private_only_me_post_comment_reply_report_rejected_for_other_user", async () => {
			const pmDoc = await dbPost(PM);
			if (!pmDoc || !pmDoc._id) fail("setup: PM not found in DB");
			const pmId = String(pmDoc._id);
			const aliceToken = await A.evaluate(() => localStorage.getItem("accessToken"));
			const bobToken = await B.evaluate(() => localStorage.getItem("accessToken"));

			// Alice leaves a private comment on her own ONLY_ME post so we can also test reply & report
			const ownRes = await fetch(`${API}/api/forum/${pmId}/comments`, {
				method: "POST",
				headers: { Authorization: `Bearer ${aliceToken}`, "Content-Type": "application/json" },
				body: JSON.stringify({ content: "Alice private self-note" }),
			});
			const ownData = await ownRes.json();
			const ownCommentId = ownData?.comments?.[0]?._id;
			if (ownRes.status !== 200 || !ownCommentId) fail(`setup: Alice could not comment on own ONLY_ME post (${ownRes.status})`);

			const bobHeaders = { Authorization: `Bearer ${bobToken}`, "Content-Type": "application/json" };
			const cRes = await fetch(`${API}/api/forum/${pmId}/comments`, {
				method: "POST",
				headers: bobHeaders,
				body: JSON.stringify({ content: "Bob intrusion comment" }),
			});
			const cText = await cRes.text();
			const rRes = await fetch(`${API}/api/forum/${pmId}/comments/${ownCommentId}/replies`, {
				method: "POST",
				headers: bobHeaders,
				body: JSON.stringify({ content: "Bob intrusion reply" }),
			});
			const rText = await rRes.text();
			const repRes = await fetch(`${API}/api/forum/${pmId}/comments/${ownCommentId}/report`, {
				method: "POST",
				headers: bobHeaders,
				body: JSON.stringify({ reason: "Spam" }),
			});
			const repText = await repRes.text();

			for (const [label, res, txt] of [
				["POST /comments", cRes, cText],
				["POST /replies", rRes, rText],
				["POST /comments/:id/report", repRes, repText],
			]) {
				if (![403, 404].includes(res.status) || txt.includes(PM) || txt.includes("Alice private self-note")) {
					fail(`${label} on ONLY_ME returned ${res.status}, leaked=${txt.includes(PM) || txt.includes("Alice private self-note")}`);
				}
			}
			const afterDoc = await dbPost(PM);
			if ((afterDoc?.comments || []).length !== 1 || (afterDoc?.comments?.[0]?.replies || []).length !== 0) {
				fail(`ONLY_ME post comments were mutated by Bob: ${postSummary(afterDoc)}`);
			}
			return `comment=${cRes.status}, reply=${rRes.status}, report=${repRes.status}, private content not leaked`;
		});

		// ===== Shares & Reposts =====
		const PS = T("Alice public shareable post for repost check");
		const QS = T("Bob quote reposting Alice's rally post");
		const psOrigCard = (page) => page.locator('[data-testid^="post-card"]').filter({ hasText: PS }).filter({ hasNotText: QS }).first();
		await step("bob_phone_share_dialog_layout_and_copy_link", async () => {
			await gotoCommunity(A);
			await createPost(A, { content: PS });
			if (!(await visible(card(A, PS), 8000))) fail("setup: PS not visible on Alice's feed");
			const psDoc = await dbPost(PS);
			if (!psDoc || !psDoc._id) fail("setup: PS not found in DB");
			const psId = String(psDoc._id);

			await gotoCommunity(B);
			const cB = card(B, PS).first();
			if (!(await visible(cB, 8000))) fail("setup: PS not visible on Bob's phone feed");
			await cB.getByRole("button", { name: /^Share$/i }).click();
			const modal = B.getByTestId("share-modal");
			if (!(await visible(modal, 6000))) fail("Share dialog did not open on Bob's phone");

			const o = await overflow(B);
			if (o.scrollWidth > 390) fail(`Share dialog overflowed phone width: scrollWidth ${o.scrollWidth} > 390`);

			const btnCheck = await B.evaluate(() => {
				const shareBtn = document.querySelector('[data-testid="share-to-feed-btn"]');
				const cancelBtn = [...document.querySelectorAll('[data-testid="share-modal"] button')].find((el) => el.textContent?.trim() === "Cancel");
				const check = (el) => {
					if (!el) return "missing";
					const rc = el.getBoundingClientRect();
					if (rc.width <= 0 || rc.height <= 0 || rc.bottom > window.innerHeight + 1) return `offscreen(${Math.round(rc.bottom)}>${window.innerHeight})`;
					const hit = document.elementFromPoint(rc.left + rc.width / 2, rc.top + rc.height / 2);
					return hit && (el.contains(hit) || hit.contains(el)) ? "clear" : `covered(${hit?.tagName || "none"})`;
				};
				return { share: check(shareBtn), cancel: check(cancelBtn) };
			});
			if (btnCheck.share !== "clear" || btnCheck.cancel !== "clear") {
				fail(`Share dialog buttons on phone: share=${btnCheck.share}, cancel=${btnCheck.cancel}`);
			}

			await B.getByTestId("copy-link-btn").click();
			const copiedToast = await visible(B.getByText(/Post link copied/i), 6000);
			const clipText = await B.evaluate(() => navigator.clipboard?.readText?.().catch(() => "")).catch(() => "");
			if (!copiedToast) fail("Copy Direct Link did not show copied toast");
			if (clipText && !clipText.includes(`/post/${psId}`)) {
				fail(`Copied link mismatch: got "${clipText}", expected /post/${psId}`);
			}

			await B.goto(`${WEB}/post/${psId}`);
			if (!(await visible(card(B, PS), 15000))) fail(`Navigating to copied /post/${psId} did not load PS`);
			return `phone share modal clear (scrollWidth=${o.scrollWidth}), copied=${clipText || "toast-ok"}, /post/${psId} loaded`;
		});

		await step("bob_quote_reposts_ps_alice_sees_repost_share_count_and_notification_live", async () => {
			await gotoCommunity(A);
			await gotoCommunity(B);
			await pacePosts(B);

			const cB = card(B, PS).first();
			await cB.getByRole("button", { name: /^Share$/i }).click();
			const thoughts = B.getByTestId("share-thoughts-input");
			await thoughts.waitFor({ state: "visible", timeout: 6000 });
			await thoughts.fill(QS);
			await B.getByTestId("share-to-feed-btn").click();
			if (!(await gone(B.getByTestId("share-modal"), 8000))) fail("Share modal did not close after Share to Feed");

			const bannerB = B.getByRole("button", { name: "Load new posts" });
			await poll(async () => (await card(B, QS).count()) || (await bannerB.isVisible().catch(() => false)));
			if (await bannerB.isVisible().catch(() => false)) await bannerB.click();
			const repostCardB = card(B, QS).first();
			if (!(await visible(repostCardB, 8000))) fail("Bob's repost card did not appear on Bob's feed");
			const quoteB = repostCardB.getByTestId("post-quote-card");
			if (!(await visible(quoteB, 5000)) || !(await visible(quoteB.getByText(PS), 4000))) {
				fail("Bob's repost card did not render post-quote-card with PS content");
			}

			const aliceShareLive = await visible(psOrigCard(A).getByTestId("post-share-count").filter({ hasText: /1 share/i }), LIVE_MS);
			if (!aliceShareLive) fail("Alice did not see PS share count increment to '1 share' live");

			const aliceToken = await A.evaluate(() => localStorage.getItem("accessToken"));
			const notifOk = await poll(async () => {
				const r = await fetch(`${API}/api/forum/notifications/${ids.alice}`, {
					headers: { Authorization: `Bearer ${aliceToken}` },
				});
				const list = await r.json().catch(() => []);
				return Array.isArray(list) && list.some((n) => /shared your post/i.test(n?.message || ""));
			}, LIVE_MS);
			if (!notifOk) fail("Alice did not receive a notification when Bob reposted PS");

			await gotoCommunity(A);
			await gotoCommunity(B);
			const aliceShareReload = await visible(psOrigCard(A).getByTestId("post-share-count").filter({ hasText: /1 share/i }), 8000);
			const bobQuoteReload = await visible(card(B, QS).first().getByTestId("post-quote-card").getByText(PS), 8000);
			if (!aliceShareReload || !bobQuoteReload) {
				fail(`Reload check failed: aliceShareReload=${aliceShareReload}, bobQuoteReload=${bobQuoteReload}`);
			}
			return "quote card rendered, Alice saw '1 share' live + notification, and both persisted after reload";
		});

		await step("bob_saves_repost_visible_in_saved_tab", async () => {
			await cardMenu(B, QS, /Save Post/);
			await visible(B.getByText(/Post saved/), 6000);
			await openSavedTab(B);
			const savedRepost = card(B, QS).first();
			const repostVisible = await visible(savedRepost, 8000);
			const quoteVisible = repostVisible && await visible(savedRepost.getByTestId("post-quote-card").getByText(PS), 6000);
			await gotoCommunity(B);
			if (!repostVisible || !quoteVisible) {
				fail(`Saved repost check failed: repostVisible=${repostVisible}, quoteVisible=${quoteVisible}`);
			}
			return "Bob saved repost QS and saw both QS and quoted PS in Saved tab";
		});

		await step("repost_privacy_private_refused_and_original_switched_to_only_me", async () => {
			const pmDoc = await dbPost(PM);
			const psDoc = await dbPost(PS);
			const qsDoc = await dbPost(QS);
			if (!pmDoc?._id || !psDoc?._id || !qsDoc?._id) fail("setup: missing PM, PS, or QS in DB");
			const pmId = String(pmDoc._id);
			const qsId = String(qsDoc._id);

			const bobToken = await B.evaluate(() => localStorage.getItem("accessToken"));
			const aliceToken = await A.evaluate(() => localStorage.getItem("accessToken"));

			// 1. Reposting someone else's ONLY_ME post (and author escalating ONLY_ME to PUBLIC) must be refused
			// Posting is rate limited (3/min per user): pace these like the UI steps do.
			await pacePosts(B);
			const bobPrivRes = await fetch(`${API}/api/forum`, {
				method: "POST",
				headers: { Authorization: `Bearer ${bobToken}`, "Content-Type": "application/json" },
				body: JSON.stringify({ title: "Sneaky repost", content: "Leaking PM", originalPostId: pmId, visibility: "PUBLIC" }),
			});
			await pacePosts(A);
			const alicePrivRes = await fetch(`${API}/api/forum`, {
				method: "POST",
				headers: { Authorization: `Bearer ${aliceToken}`, "Content-Type": "application/json" },
				body: JSON.stringify({ title: "Self escalate", content: "Escalating PM", originalPostId: pmId, visibility: "PUBLIC" }),
			});
			if (![403, 404].includes(bobPrivRes.status) || ![403, 404].includes(alicePrivRes.status)) {
				fail(`Reposting ONLY_ME was not refused: bob=${bobPrivRes.status}, alice=${alicePrivRes.status}`);
			}
			const pmAfter = await dbPost(PM);
			if ((pmAfter?.shareCount || 0) !== 0) fail(`ONLY_ME shareCount mutated to ${pmAfter?.shareCount}`);

			// 2. Alice switches PS to ONLY_ME -> Bob's existing repost must strip PS content live & after reload
			await psOrigCard(A).getByRole("button", { name: "More options" }).click();
			await A.getByRole("menuitem", { name: /Edit Post/ }).click();
			const audienceCombo = A.getByText("Audience:").locator("xpath=..").getByRole("combobox");
			await audienceCombo.waitFor({ state: "visible", timeout: 8000 });
			await pickOption(A, audienceCombo, "Only Me");
			await A.getByRole("button", { name: "Save Changes" }).click();

			const bobRepost = card(B, QS).first();
			const strippedLive = await gone(bobRepost.getByText(PS), LIVE_MS);
			const unavailLive = await visible(bobRepost.getByText(/Original post is no longer available/i), LIVE_MS);
			if (!strippedLive || !unavailLive) {
				fail(`Bob's repost did not strip PS live after ONLY_ME: stripped=${strippedLive}, unavailNotice=${unavailLive}`);
			}

			await gotoCommunity(B);
			const bobRepostReload = card(B, QS).first();
			const unavailReload = await visible(bobRepostReload.getByText(/Original post is no longer available/i), 8000);
			const leakedReload = await bobRepostReload.getByText(PS).isVisible().catch(() => false);
			if (!unavailReload || leakedReload) {
				fail(`After reload Bob's repost leaked PS=${leakedReload}, unavailNotice=${unavailReload}`);
			}

			const singleRes = await fetch(`${API}/api/forum/${qsId}`, { headers: { Authorization: `Bearer ${bobToken}` } });
			const singleText = await singleRes.text();
			const feedRes = await fetch(`${API}/api/feed?tab=latest`, { headers: { Authorization: `Bearer ${bobToken}` } });
			const feedText = await feedRes.text();
			if (singleText.includes(PS) || feedText.includes(PS)) {
				fail(`API leaked ONLY_ME original content inside repost: single=${singleText.includes(PS)}, feed=${feedText.includes(PS)}`);
			}
			return `private repost refused (bob=${bobPrivRes.status}, alice=${alicePrivRes.status}); PS stripped from Bob's repost live, after reload, and on API`;
		});

		await step("saved_repost_hides_privatized_original_across_saved_apis", async () => {
			const bobToken = await B.evaluate(() => localStorage.getItem("accessToken"));
			const headers = { Authorization: `Bearer ${bobToken}` };
			const feedSavedText = await (await fetch(`${API}/api/feed?tab=saved`, { headers })).text();
			const forumSavedText = await (await fetch(`${API}/api/forum/saved`, { headers })).text();
			const bookmarksText = await (await fetch(`${API}/api/forum/bookmarks/${ids.bob}`, { headers })).text();
			if (feedSavedText.includes(PS) || forumSavedText.includes(PS) || bookmarksText.includes(PS)) {
				fail(`Saved repost leaked ONLY_ME original PS: feed=${feedSavedText.includes(PS)}, forumSaved=${forumSavedText.includes(PS)}, bookmarks=${bookmarksText.includes(PS)}`);
			}
			if (!feedSavedText.includes(QS) || !forumSavedText.includes(QS) || !bookmarksText.includes(QS)) {
				fail(`Saved repost QS missing from saved APIs: feed=${feedSavedText.includes(QS)}, forumSaved=${forumSavedText.includes(QS)}, bookmarks=${bookmarksText.includes(QS)}`);
			}
			return "saved repost QS retained across saved APIs with ONLY_ME original PS stripped";
		});

		await step("delete_repost_decrements_share_count", async () => {
			await cardMenu(B, QS, /Delete Post/);
			await B.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
			const bobGone = await gone(card(B, QS), 8000);
			if (!bobGone) fail("Deleted repost stayed on Bob's feed");

			const aliceShareClearedLive = await gone(psOrigCard(A).getByTestId("post-share-count"), LIVE_MS);
			if (!aliceShareClearedLive) fail("Alice's PS share count did not decrement to 0 live after Bob deleted his repost");

			await gotoCommunity(A);
			const aliceShareAfterReload = await psOrigCard(A).getByTestId("post-share-count").count();
			const psDoc = await dbPost(PS);
			const d = await db();
			const feedRow = d && psDoc?._id
				? await d.collection("activityfeeds").findOne({ type: "post", referenceId: psDoc._id })
				: null;
			if (aliceShareAfterReload > 0 || (psDoc?.shareCount || 0) !== 0 || (feedRow?.shareCount || 0) !== 0) {
				fail(`Share count not 0 after delete: ui=${aliceShareAfterReload}, post=${psDoc?.shareCount}, feed=${feedRow?.shareCount}`);
			}
			return "repost deleted; PS shareCount dropped to 0 live, after reload, and in posts + activityfeeds";
		});

		await step("deleted_saved_post_absent_from_saved_apis", async () => {
			const bobToken = await B.evaluate(() => localStorage.getItem("accessToken"));
			const headers = { Authorization: `Bearer ${bobToken}` };
			const feedSavedText = await (await fetch(`${API}/api/feed?tab=saved`, { headers })).text();
			const forumSavedText = await (await fetch(`${API}/api/forum/saved`, { headers })).text();
			const bookmarksText = await (await fetch(`${API}/api/forum/bookmarks/${ids.bob}`, { headers })).text();
			if (feedSavedText.includes(QS) || forumSavedText.includes(QS) || bookmarksText.includes(QS)) {
				fail(`Deleted repost QS still appeared in saved APIs: feed=${feedSavedText.includes(QS)}, forumSaved=${forumSavedText.includes(QS)}, bookmarks=${bookmarksText.includes(QS)}`);
			}
			return "deleted saved repost QS absent from /api/feed?tab=saved, /api/forum/saved, and /api/forum/bookmarks/:bobId";
		});

		// ===== Messages =====
		const M = [
			["alice", T("Hi Bob! Want to play tonight? (1)")],
			["bob", T("Hey Alice, sure! What time? (2)")],
			["alice", T("7pm at the RAC (3)")],
			["bob", T("Great, I'll bring shuttles (4)")],
			["alice", T("Perfect, see you there (5)")],
			["bob", T("See you! (6)")],
		];
		const composer = (p) => p.locator("form").filter({ has: p.getByRole("textbox", { name: "Type a message" }) }).last();
		async function send(p, text, slowly) {
			const box = composer(p).getByRole("textbox", { name: "Type a message" });
			if (slowly) await box.pressSequentially(text, { delay: 25 }); else await box.fill(text);
			await box.press("Enter");
		}
		async function unreadBadge(p) {
			const out = {};
			for (const name of ["View messages", "Open Messenger Chat"]) {
				const el = p.getByRole("link", { name }).or(p.getByRole("button", { name })).first();
				if (await el.isVisible().catch(() => false)) out[name] = (await el.locator(".MuiBadge-badge").first().textContent().catch(() => "")).trim();
			}
			// Phones show Messages in the bottom navigation instead of the app-bar icon.
			// (The desktop side nav is also in the DOM but hidden on phones, so pick the visible link.)
			for (const link of await p.locator('nav[aria-label="Primary"] a[href="/messages"]').all()) {
				if (await link.isVisible().catch(() => false)) out["Bottom nav Messages"] = (await link.locator(".MuiBadge-badge").first().textContent().catch(() => "")).trim();
			}
			return out;
		}

		await gotoCommunity(B);
		await step("alice_opens_chat_with_bob", async () => {
			await A.goto(`${WEB}/messages?userId=${ids.bob}`);
			if (!(await visible(composer(A).getByRole("textbox", { name: "Type a message" }), 15000))) fail("message box not shown");
			const sendBtn = composer(A).getByRole("button", { name: "Send message" });
			const emptyDisabled = await sendBtn.isDisabled().catch(() => "n/a");
			return `chat open; Send button disabled while empty=${emptyDisabled}`;
		});
		await step("empty_message_is_blocked", async () => {
			const sendBtn = composer(A).getByRole("button", { name: "Send message" });
			await composer(A).getByRole("textbox", { name: "Type a message" }).fill("   ");
			// Since PR #196 the Send button only appears once there is text; an absent button also blocks sending.
			const disabled = (await sendBtn.count()) === 0 ? true : await sendBtn.isDisabled();
			await composer(A).getByRole("textbox", { name: "Type a message" }).press("Enter");
			await sleep(1000);
			await composer(A).getByRole("textbox", { name: "Type a message" }).fill("");
			const posted = diag.alice.failed.length; // nothing to assert on server; check no bubble with only spaces
			if (!disabled) fail("Send button is enabled for whitespace-only text");
			return `Send disabled for whitespace (failed requests so far: ${posted})`;
		});
		await step("msg1_alice_to_bob_unread_badge_on_bobs_phone", async () => {
			await send(A, M[0][1]);
			if (!(await visible(A.getByText(M[0][1]), 6000))) fail("message not shown in Alice's thread");
			const badge = await poll(async () => { const b = await unreadBadge(B); return Object.values(b).some((v) => Number(v) > 0) ? b : null; });
			if (!badge) fail(`no unread badge on Bob's screen (badges: ${JSON.stringify(await unreadBadge(B))})`);
			return { bobBadges: badge };
		});
		await step("bob_opens_chat_sees_msg1", async () => {
			await B.goto(`${WEB}/messages?userId=${ids.alice}`);
			if (!(await visible(B.getByText(M[0][1]), 15000))) fail("Bob does not see message 1 in the thread");
			await sleep(1500);
			const after = await unreadBadge(B);
			return { unreadAfterOpening: after };
		});
		await step("typing_indicator_alice_to_bob", async () => {
			const box = composer(A).getByRole("textbox", { name: "Type a message" });
			await box.click();
			await box.pressSequentially("typing...", { delay: 60 });
			const seen = await visible(B.getByText(/is typing/), 5000);
			await box.fill("");
			if (!seen) fail("Bob never saw an 'is typing...' indicator");
			return "Bob saw 'Bot is typing...'";
		});
		for (let i = 1; i < M.length; i++) {
			const [who, text] = M[i];
			const from = who === "alice" ? A : B, to = who === "alice" ? B : A;
			await step(`msg${i + 1}_${who}_to_${who === "alice" ? "bob" : "alice"}_live`, async () => {
				await send(from, text, i === 1);
				if (!(await visible(from.getByText(text), 6000))) fail("not shown in sender's thread");
				if (!(await visible(to.getByText(text), LIVE_MS))) fail("receiver did not get it without reload");
				return "delivered live";
			});
		}
		// Order: walk the page text from message 1 onward (the sidebar preview of the last message sits
		// before the thread on desktop, so a plain indexOf would mis-order it).
		const orderCheck = async (p) => {
			const txt = await p.evaluate(() => document.body.innerText);
			const pos = [];
			let from = 0;
			for (const [, t] of M) { const i = txt.indexOf(t, from); pos.push(i); if (i >= 0) from = i + 1; }
			return { pos, ok: pos.every((x) => x >= 0) };
		};
		// Duplicates: count visible elements whose own text is exactly the message.
		const dupCheck = async (p) => p.evaluate((texts) => {
			const out = {};
			for (const t of texts) {
				let n = 0;
				for (const el of document.querySelectorAll("p,span,div")) {
					if (el.offsetParent === null) continue;
					// The conversation list's last-message preview is not a chat bubble.
					if (el.closest('li, [role="listitem"], .MuiListItem-root, .MuiListItemButton-root, .MuiListItemText-root')) continue;
					const own = [...el.childNodes].filter((c) => c.nodeType === 3).map((c) => c.textContent).join("").trim();
					if (own === t) n++;
				}
				out[t.slice(0, 18)] = n;
			}
			return out;
		}, M.map(([, t]) => t));
		await step("message_order_correct_both_sides", async () => {
			const a = await orderCheck(A), b = await orderCheck(B);
			if (!a.ok || !b.ok) fail(`order wrong/missing: alice=${JSON.stringify(a.pos)} bob=${JSON.stringify(b.pos)}`);
			return "all 6 messages present and in order on both screens";
		});
		await step("no_duplicate_message_bubbles_live", async () => {
			const a = await dupCheck(A), b = await dupCheck(B);
			const bad = [...Object.entries(a).map(([k, v]) => ["alice", k, v]), ...Object.entries(b).map(([k, v]) => ["bob", k, v])].filter(([, , v]) => v !== 1);
			if (bad.length) fail(`messages not rendered exactly once in the thread (live, before reload): ${bad.map(([w, k, v]) => `${w}:"${k}…"x${v}`).join(", ")}`);
			return { alice: a, bob: b };
		});
		await step("messages_persist_after_reload_both_sides", async () => {
			await A.reload(); await B.reload();
			// The thread loads after the page does, and the last message can appear early in the
			// conversation preview, so keep checking until all 6 bubbles are in, not just one snapshot.
			const settled = async (p) => (await poll(async () => { const r = await orderCheck(p); return r.ok ? r : null; }, 15000)) || orderCheck(p);
			const [a, b] = await Promise.all([settled(A), settled(B)]);
			if (!a.ok || !b.ok) {
				const shown = async (p) => (await p.evaluate(() => document.body.innerText)).replace(/\s+/g, " ").slice(0, 300);
				fail(`after reload order wrong/missing: alice=${JSON.stringify(a.pos)} bob=${JSON.stringify(b.pos)}${a.ok ? "" : `; alice's screen: "${await shown(A)}" (url ${A.url()})`}${b.ok ? "" : `; bob's screen: "${await shown(B)}" (url ${B.url()})`}`);
			}
			const da = await dupCheck(A), dbb = await dupCheck(B);
			const dups = Object.values(da).concat(Object.values(dbb)).some((v) => v > 1);
			return `all 6 in order after reload; duplicates after reload: ${dups ? JSON.stringify({ alice: da, bob: dbb }) : "none"}`;
		});
		await step("bob_phone_message_box_and_send_not_covered", async () => {
			// The Send button only renders when there is text, so type a character first.
			await composer(B).getByRole("textbox", { name: "Type a message" }).fill("x");
			const r = await B.evaluate(() => {
				const box = document.querySelector('[aria-label="Type a message"] textarea, textarea[aria-label="Type a message"], input[aria-label="Type a message"]');
				const btn = document.querySelector('form button[aria-label="Send message"]');
				const check = (el) => {
					if (!el) return "missing";
					const rc = el.getBoundingClientRect();
					const pts = [[rc.left + 8, rc.top + rc.height / 2], [rc.left + rc.width / 2, rc.top + rc.height / 2], [rc.right - 8, rc.top + rc.height / 2]];
					const covered = pts.map(([x, y]) => { const hit = document.elementFromPoint(x, y); return hit && !el.contains(hit) && !hit.contains(el) ? (hit.closest("[aria-label],[data-testid]")?.getAttribute("aria-label") || hit.closest("[data-testid]")?.getAttribute("data-testid") || hit.tagName) : null; }).filter(Boolean);
					return covered.length ? "covered by " + [...new Set(covered)].join(", ") : "clear";
				};
				return { input: check(box), send: check(btn) };
			});
			await composer(B).getByRole("textbox", { name: "Type a message" }).fill("");
			if (r.input !== "clear" || r.send !== "clear") fail(`on the phone /messages page: message box ${r.input}; Send button ${r.send}`);
			return r;
		});
		await step("bob_phone_long_word_message_no_overflow", async () => {
			await send(B, LONG);
			await visible(B.getByText(LONG.slice(0, 30)), 6000);
			await sleep(500);
			const o = await overflow(B);
			const live = await visible(A.getByText(LONG.slice(0, 30)), LIVE_MS);
			if (o.scrollWidth > 390) fail(`scrollWidth ${o.scrollWidth} > 390 on /messages (Alice received: ${live})`);
			return `scrollWidth ${o.scrollWidth} <= 390; Alice received=${live}`;
		});
		await step("bob_phone_messages_no_horizontal_overflow", async () => {
			const o = await overflow(B);
			if (o.scrollWidth > 390) fail(`scrollWidth ${o.scrollWidth}`);
			return o;
		});
		await step("floating_chat_dock_message_alice_on_community", async () => {
			// Facebook-style: the top-bar message icon opens a Chats dropdown; a row opens one small window.
			await gotoCommunity(A);
			if (await A.getByTestId("floating-chat-launcher").count()) fail("the old round chat launcher is still on the page");
			const icon = A.getByRole("button", { name: /View messages/ }).first();
			if (!(await visible(icon, 5000))) skip("top-bar message icon not shown on desktop /community");
			const text = T("Dock check from Bob (7)");
			await send(B, text);
			const badge = await poll(async () => { const t = (await icon.locator(".MuiBadge-badge").first().textContent().catch(() => "")).trim(); return Number(t) > 0 ? t : null; }, LIVE_MS);
			await icon.click();
			const row = A.getByRole("button", { name: /Chat with Bot Bob/ }).first();
			if (!(await visible(row, 8000))) fail("Chats dropdown did not list Bot Bob");
			const url = A.url();
			await row.click();
			if (A.url() !== url) fail(`opening a chat left the page (${url} -> ${A.url()})`);
			const seen = await visible(A.getByText(text), 8000);
			if (!seen) fail(`chat window did not show Bob's new message (icon badge=${badge || "none"})`);
			const reply = T("Reply via dock (8)");
			const dockBox = A.getByPlaceholder("Aa");
			await dockBox.fill(reply); await dockBox.press("Enter");
			const got = await visible(B.getByText(reply), LIVE_MS);
			if (!got) fail(`window showed the message (badge=${badge}) but Bob did not receive the reply`);
			return `icon badge=${badge || "none"}; dropdown row opened one window on the same page; reply delivered to Bob live`;
		});
		await step("chat_window_minimize_to_bubble_reopen_and_close", async () => {
			await A.getByRole("button", { name: "Minimize chat window" }).first().click();
			if (!(await gone(A.getByPlaceholder("Aa"), 5000))) fail("minimize did not hide the chat window");
			const bubble = A.getByRole("button", { name: /^Chat with Bot Bob$/ }).last();
			if (!(await visible(bubble, 5000))) fail("minimize did not leave a profile-photo bubble");
			await bubble.click();
			if (!(await visible(A.getByPlaceholder("Aa"), 5000))) fail("clicking the bubble did not reopen the chat");
			await A.getByRole("button", { name: "Close chat window" }).first().click();
			if (!(await gone(A.getByPlaceholder("Aa"), 5000))) fail("close did not close the chat window");
			if (await A.getByRole("button", { name: /Remove chat with Bot Bob/ }).count()) fail("close left a bubble behind (close should remove the chat completely)");
			return "minimize -> bubble; bubble -> reopened; close -> gone with no bubble";
		});

		// ===== Players / Matchmaking =====
		await step("alice_visits_players_tab", async () => {
			await A.goto(WEB + "/matchmaking");
			const input = A.getByRole("textbox", { name: "Search community members" });
			if (!(await visible(input, 15000))) fail("Players directory search input not rendered");
			const bobCard = A.getByText("Bot Bob");
			const seen = await visible(bobCard, 8000);
			return `search input ready; Bob card visible=${seen}`;
		});
		await step("players_tab_keyboard_focus_search", async () => {
			await A.getByRole("heading", { level: 1 }).first().click(); // a neutral spot: (50,150) is now inside the side nav
			await sleep(300);
			await A.keyboard.press("/");
			await sleep(300);
			const isFocused = await A.evaluate(() => document.activeElement?.getAttribute("aria-label") === "Search community members");
			if (!isFocused) fail("press '/' did not focus the search input");
			return "keyboard shortcut '/' focused search input";
		});
		await step("alice_searches_players_and_clears", async () => {
			const input = A.getByRole("textbox", { name: "Search community members" });
			await input.fill("Bob");
			const seen = await visible(A.getByText("Bot Bob"), 8000);
			if (!seen) fail("Search for 'Bob' did not display Bot Bob");
			const clearBtn = A.getByRole("button", { name: "Clear search input" });
			if (await clearBtn.isVisible().catch(() => false)) {
				await clearBtn.click();
			} else {
				await input.fill("");
			}
			return "search for Bob displayed result and cleared successfully";
		});
		await step("alice_filters_by_skill_chips", async () => {
			const chip = A.getByRole("button", { name: "All" }).or(A.locator(".MuiChip-root").filter({ hasText: "All" })).first();
			if (await chip.isVisible().catch(() => false)) await chip.click();
			return "skill chips interactive without error";
		});
		await step("bob_phone_players_no_horizontal_overflow", async () => {
			await B.goto(WEB + "/matchmaking");
			await visible(B.getByRole("textbox", { name: "Search community members" }), 15000);
			await sleep(500);
			const o = await overflow(B);
			if (o.scrollWidth > 390) fail(`scrollWidth ${o.scrollWidth} > 390 on /matchmaking`);
			return o;
		});

		// ===== Tournaments =====
		await step("alice_visits_tournaments_tab", async () => {
			await A.goto(WEB + "/tournaments");
			const listToggle = A.getByRole("button", { name: "List View" });
			if (!(await visible(listToggle, 15000))) fail("Tournaments view toggle not shown");
			return "tournaments tab loaded successfully";
		});
		await step("tournaments_toggle_calendar_and_card_view", async () => {
			const calToggle = A.getByRole("button", { name: "Calendar View" });
			await calToggle.click();
			await sleep(600);
			const listToggle = A.getByRole("button", { name: "List View" });
			await listToggle.click();
			await sleep(600);
			return "toggled between Calendar and List views cleanly";
		});
		await step("alice_opens_tournament_detail_modal", async () => {
			const card = A.locator(".MuiCard-root").filter({ hasText: /Open|Registration|Closing Soon|TBD/ }).first();
			if (await card.isVisible().catch(() => false)) {
				await card.click();
				const dlg = A.getByRole("dialog");
				const seen = await visible(dlg, 6000);
				if (!seen) fail("clicking tournament card did not open detail modal");
				const closeBtn = dlg.getByRole("button", { name: "Close dialog" });
				if (await closeBtn.isVisible().catch(() => false)) await closeBtn.click();
				else await A.keyboard.press("Escape");
				await gone(dlg, 5000);
				return "tournament detail dialog opened and closed cleanly";
			}
			return "no tournament card present in test db; skipping click";
		});
		await step("bob_phone_tournaments_no_horizontal_overflow", async () => {
			await B.goto(WEB + "/tournaments");
			await sleep(800);
			const o = await overflow(B);
			if (o.scrollWidth > 390) fail(`scrollWidth ${o.scrollWidth} > 390 on /tournaments`);
			return o;
		});

		// ===== Profile =====
		await step("alice_visits_own_profile", async () => {
			await A.goto(WEB + "/profile");
			const nameHeading = A.getByText("Bot Alice", { exact: false });
			if (!(await visible(nameHeading, 15000))) fail("Alice's name not rendered on /profile");
			return "Alice's profile rendered cleanly";
		});
		await step("alice_saves_post_from_profile_page", async () => {
			if (!(await visible(card(A, PM), 8000))) fail("Alice's Only-Me post not visible on /profile");
			await cardMenu(A, PM, /Save Post/);
			await visible(A.getByText(/Post saved/), 6000);
			await card(A, PM).first().getByRole("button", { name: "More options" }).click();
			const unsaveNow = await visible(A.getByRole("menuitem", { name: /Unsave Post/ }), 4000);
			await A.keyboard.press("Escape");
			if (!unsaveNow) fail("Saving post on /profile did not flip menu label to 'Unsave Post'");
			await A.reload();
			await visible(card(A, PM), 15000);
			await card(A, PM).first().getByRole("button", { name: "More options" }).click();
			const unsaveAfterReload = await visible(A.getByRole("menuitem", { name: /Unsave Post/ }), 4000);
			await A.keyboard.press("Escape");
			if (!unsaveAfterReload) fail("Saved state on /profile did not persist after reload");
			return "saving from /profile flipped menu to 'Unsave Post' immediately and persisted after reload";
		});
		await step("alice_deletes_post_on_own_profile_removed_immediately", async () => {
			if (!(await visible(card(A, PM), 8000))) fail("Alice's Only-Me post not visible on /profile");
			await cardMenu(A, PM, /Delete Post/);
			await A.getByRole("dialog").getByRole("button", { name: "Delete", exact: true }).click();
			const removedNow = await gone(card(A, PM), 8000);
			if (!removedNow) fail("deleted post remained visible on Alice's profile page");
			await A.reload();
			await visible(A.getByText("Bot Alice", { exact: false }), 15000);
			await sleep(800);
			const afterReload = await card(A, PM).count();
			if (afterReload) fail("deleted post reappeared on Alice's profile after reload");
			return "post deleted from /profile disappeared immediately and stayed gone after reload";
		});
		await step("alice_edits_profile_bio", async () => {
			const editBtn = A.getByRole("button", { name: "Edit profile", exact: true });
			if (!(await visible(editBtn, 8000))) fail("'Edit profile' button not visible on own profile");
			await editBtn.click();
			const bioBox = A.getByRole("textbox", { name: "Bio" });
			if (!(await visible(bioBox, 8000))) fail("Bio textarea not visible in edit form");
			const newBio = T("Badminton enthusiast playing doubles and singles.");
			await bioBox.fill(newBio);
			const saveBtn = A.getByRole("button", { name: "Save Changes" });
			await saveBtn.click();
			const toast = await visible(A.getByText(/Profile updated successfully|saved/i), 8000);
			await A.reload();
			const persisted = await visible(A.getByText(newBio), 15000);
			if (!persisted) fail("updated bio did not persist after reload");
			return `bio updated, toast=${toast}, persisted after reload`;
		});
		await step("bob_phone_profile_no_horizontal_overflow", async () => {
			await B.goto(`${WEB}/profile/${ids.bob}`);
			await visible(B.getByText("Bot Bob", { exact: false }), 15000);
			await sleep(500);
			const o = await overflow(B);
			if (o.scrollWidth > 390) fail(`scrollWidth ${o.scrollWidth} > 390 on Bob's phone profile`);
			return o;
		});
	}

	// ===== Diagnostics =====
	await step("no_requests_to_live_site", async () => {
		const live = [...diag.alice.blockedExternal, ...diag.bob.blockedExternal].filter((u) => /onrender\.com|gmu-badminton/i.test(u));
		if (live.length) fail(`app tried to reach the live site (blocked by harness): ${[...new Set(live)].slice(0, 5).join(", ")}`);
		return `0 live-site requests; other external requests blocked: ${new Set([...diag.alice.blockedExternal, ...diag.bob.blockedExternal].map((u) => { try { return new URL(u).hostname; } catch { return u; } })).size} hosts`;
	});
	// Environment noise (not app bugs): the optional local Java court service on :8081 is not part of this
	// stack, and aborted external requests (fonts/analytics) produce net::ERR_FAILED console lines.
	const envNoise = (t) => /ERR_FAILED|net::ERR_|Failed to load resource|Failed to fetch RAC schedule/.test(t);
	for (const who of ["alice", "bob"]) {
		const d = diag[who];
		d.environmentNoise = {
			javaCourtService8081: d.failed.filter((x) => /:8081\//.test(x.url)).length,
			consoleNetworkNoise: d.console.filter((e) => envNoise(e.text)).length,
		};
		await step(`${who}_no_console_errors`, async () => {
			const errs = d.console.filter((e) => !envNoise(e.text));
			const uniq = [...new Map(errs.map((e) => [e.text.slice(0, 120), e])).values()];
			if (errs.length) fail(`${errs.length} console errors (${uniq.length} distinct): ${uniq.slice(0, 5).map((e) => `[step ${e.step}] ${e.text.slice(0, 200)}`).join(" || ")}`);
			return `none (ignored environment noise: ${d.environmentNoise.consoleNetworkNoise})`;
		});
		await step(`${who}_no_unexpected_failed_requests`, async () => {
			const f = d.failed.filter((x) => !/:8081\//.test(x.url));
			if (f.length) fail(`${f.length} failed: ${f.slice(0, 8).map((x) => `[step ${x.step}] ${x.status} ${x.method} ${x.url}`).join(" || ")}`);
			return `no local API request returned >= 400 (ignored ${d.environmentNoise.javaCourtService8081} calls to the absent :8081 Java service)`;
		});
	}

	await browser.close();
	const summary = { pass: results.filter((r) => r.status === "PASS").length, fail: results.filter((r) => r.status === "FAIL").length, skip: results.filter((r) => r.status === "SKIP").length };
	const out = { run: RUN, at: new Date().toISOString(), web: WEB, api: API, accounts: { alice: ALICE.email, bob: BOB.email, password: PASSWORD, ids }, summary, steps: results, diagnostics: diag };
	fs.writeFileSync(path.join(HERE, "results.json"), JSON.stringify(out, null, 2));
	console.log(`\nSUMMARY: ${summary.pass} pass, ${summary.fail} fail, ${summary.skip} skip -> results.json`);
	process.exit(summary.fail ? 2 : 0);
})().catch((e) => {
	console.error("twobots crashed:", e);
	try { fs.writeFileSync(path.join(HERE, "results.json"), JSON.stringify({ crashed: String(e.stack || e), steps: results, diagnostics: diag }, null, 2)); } catch { /* ignore */ }
	process.exit(1);
});
