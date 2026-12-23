// End-to-end browser test: a new member's full journey through GMU Badminton.
//   - Mia (new member, desktop 1280x800)
//   - Leo (friend-to-be, desktop 1280x800)
//   - Zoe (third member, phone 390x844, isMobile, hasTouch)
//   - Ada (admin, desktop 1280x800)
//
// Run against the already-running local test stack (http://localhost:5175, http://localhost:5199):
//   NODE_PATH=".../client/node_modules;.../server/node_modules" node journey.cjs
// Env overrides: WEB_URL, API_URL, HEADED=1, LIVE_MS (default 10000).
const path = require("path");
const fs = require("fs");
const os = require("os");
const zlib = require("zlib");

const { chromium } = require("@playwright/test");

const WEB = process.env.WEB_URL || "http://localhost:5175";
const API = process.env.API_URL || "http://localhost:5199";
const HEADED = process.env.HEADED === "1";
const LIVE_MS = Number(process.env.LIVE_MS || 10000);
const HERE = __dirname;
const SHOTS = path.join(HERE, "shots");
fs.mkdirSync(SHOTS, { recursive: true });

const RUN = Date.now().toString(36).slice(-5) + Math.random().toString(36).slice(2, 4);
const PASSWORD = "TwoBots!2026";
const MIA = { key: "mia", first: "Mia", last: "Chen", email: `mia.j${RUN}@gmu.edu`, name: "Mia Chen" };
const LEO = { key: "leo", first: "Leo", last: "Park", email: `leo.j${RUN}@gmu.edu`, name: "Leo Park" };
const ZOE = { key: "zoe", first: "Zoe", last: "Kim", email: `zoe.j${RUN}@gmu.edu`, name: "Zoe Kim" };
const ADA = { key: "ada", first: "Ada", last: "Admin", email: `ada.j${RUN}@gmu.edu`, name: "Ada Admin" };

const results = [];
const diag = {
	mia: { console: [], failed: [], blockedExternal: [], sockets: [] },
	leo: { console: [], failed: [], blockedExternal: [], sockets: [] },
	zoe: { console: [], failed: [], blockedExternal: [], sockets: [] },
	ada: { console: [], failed: [], blockedExternal: [], sockets: [] },
};
let stepNo = 0;
let rateLimited = false;
let M, L, Z, AD; // pages: Mia, Leo, Zoe, Ada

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
			if (r.status() === 429 && /\/api\/auth\//.test(r.url())) {
				rateLimited = true;
			}
		}
	});
	page.on("requestfailed", (r) => {
		const error = r.failure()?.errorText || "";
		// Videos stop downloading once the browser has what it needs; Chrome reports that as "aborted".
		const videoStopped = /ERR_ABORTED/.test(error) && /\.(webm|mp4)(\?|$)/.test(r.url());
		if (isLocal(r.url()) && !/websocket|socket\.io/.test(r.url()) && !videoStopped) {
			d.failed.push({ step: stepNo, status: "net-fail", method: r.method(), url: r.url(), error });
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
	const base = `journey-${String(stepNo).padStart(2, "0")}-${label.replace(/[^a-z0-9_-]+/gi, "_").slice(0, 50)}`;
	const files = [];
	for (const [who, p] of [["mia", M], ["leo", L], ["zoe", Z], ["ada", AD]]) {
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

// ---------------- temp PNG generator (no external download) ----------------
function crc32(buf) {
	let c = 0xffffffff;
	for (let i = 0; i < buf.length; i++) {
		c ^= buf[i];
		for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
	}
	return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
	const typeBuf = Buffer.from(type, "ascii");
	const len = Buffer.alloc(4);
	len.writeUInt32BE(data.length, 0);
	const crc = Buffer.alloc(4);
	crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
	return Buffer.concat([len, typeBuf, data, crc]);
}

function makeTempPng(filePath, width = 16, height = 16) {
	const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
	const ihdr = Buffer.alloc(13);
	ihdr.writeUInt32BE(width, 0);
	ihdr.writeUInt32BE(height, 4);
	ihdr[8] = 8; // bit depth
	ihdr[9] = 2; // RGB
	ihdr[10] = 0;
	ihdr[11] = 0;
	ihdr[12] = 0;

	const rowLen = 1 + width * 3;
	const raw = Buffer.alloc(rowLen * height);
	for (let y = 0; y < height; y++) {
		const rowStart = y * rowLen;
		raw[rowStart] = 0; // filter none
		for (let x = 0; x < width; x++) {
			const off = rowStart + 1 + x * 3;
			raw[off] = 0;       // R (GMU green)
			raw[off + 1] = 102; // G
			raw[off + 2] = 51;  // B
		}
	}
	const idat = zlib.deflateSync(raw);
	const png = Buffer.concat([sig, pngChunk("IHDR", ihdr), pngChunk("IDAT", idat), pngChunk("IEND", Buffer.alloc(0))]);
	fs.writeFileSync(filePath, png);
	return filePath;
}

// ---------------- local-only DB helper (admin promotion only) ----------------
async function promoteAdminInLocalDb(userId) {
	const uri = fs.readFileSync(path.join(HERE, "mongo-uri.txt"), "utf8").trim();
	if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(uri)) {
		throw new Error("Refusing: the database is not on this computer.");
	}
	const mongoose = require("mongoose");
	await mongoose.connect(uri);
	try {
		const users = mongoose.connection.collection("users");
		const res = await users.updateOne(
			{ _id: new mongoose.Types.ObjectId(String(userId)) },
			{ $set: { role: "admin" } },
		);
		if (res.matchedCount !== 1) fail(`promoteAdminInLocalDb: user ${userId} not found`);
	} finally {
		await mongoose.disconnect();
	}
}

// ---------------- account & friendship helpers ----------------
async function signUpUI(page, u) {
	if (rateLimited) fail("Stopped: API auth rate limit reached earlier (Too many attempts)");
	await page.goto(WEB + "/auth");
	await page.getByRole("tab", { name: "Sign Up" }).click();
	await page.getByLabel("Email Address").fill(u.email);
	await page.getByLabel("Password").fill(PASSWORD);
	await page.getByRole("button", { name: "Next" }).click();
	await page.getByLabel("First Name").fill(u.first);
	await page.getByLabel("Last Name").fill(u.last);
	await page.getByRole("button", { name: "Next" }).click();
	await page.getByRole("button", { name: /Select skill level: C Level/ }).click();
	const regRes = page.waitForResponse((r) => r.url().includes("/api/auth/register") && r.request().method() === "POST", { timeout: 20000 }).catch(() => null);
	await page.getByRole("button", { name: "Complete Setup" }).click();
	const res = await regRes;
	if (res && res.status() === 429) {
		rateLimited = true;
		fail(`Too many attempts (429) registering ${u.email} — stop and wait for rate-limit window`);
	}
	const ok = await poll(async () => (await userOf(page))?.id, 25000);
	if (!ok) {
		const alert = await page.locator(".MuiAlert-message").first().textContent().catch(() => "");
		if (/too many attempts/i.test(alert)) rateLimited = true;
		fail("sign-up did not log in. Alert: " + alert);
	}
	return ok;
}

async function onboardingUI(page) {
	const welcome = page.getByText("Welcome! One quick thing");
	if (!(await visible(welcome, 8000))) fail("onboarding wizard did not appear");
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
	if (rateLimited) fail("Stopped: API auth rate limit reached earlier (Too many attempts)");
	await page.evaluate(() => {
		localStorage.removeItem("accessToken");
		localStorage.removeItem("refreshToken");
		localStorage.removeItem("user");
	});
	await page.goto(WEB + "/auth");
	await page.getByLabel("Email Address").fill(u.email);
	await page.getByLabel("Password").fill(PASSWORD);
	const loginRes = page.waitForResponse((r) => r.url().includes("/api/auth/login") && r.request().method() === "POST", { timeout: 15000 }).catch(() => null);
	await page.getByRole("button", { name: "Login", exact: true }).click();
	const res = await loginRes;
	if (res && res.status() === 429) {
		rateLimited = true;
		fail(`Too many attempts (429) logging in ${u.email} — stop and wait for rate-limit window`);
	}
	const user = await poll(async () => (await userOf(page))?.id, 15000);
	if (!user) {
		const alert = await page.locator(".MuiAlert-message").first().textContent().catch(() => "");
		if (/too many attempts/i.test(alert)) rateLimited = true;
		fail("login did not store a user. Alert: " + alert);
	}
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

// ---------------- community helpers ----------------
const card = (page, text) => page.locator('[data-testid^="post-card"]').filter({ hasText: text });
const commentsOf = (c) => c.locator('xpath=following-sibling::div[contains(@class,"MuiCollapse")][1]');

async function gotoCommunity(page) {
	await page.goto(WEB + "/community");
	await visible(page.getByTestId("facebook-composer-card"), 20000);
	await sleep(600);
}

async function createPost(page, { content }) {
	await page.getByTestId("facebook-composer-card").click();
	const dlg = page.getByRole("dialog");
	await dlg.getByRole("textbox", { name: /What's on your mind/ }).waitFor({ timeout: 8000 });
	await dlg.getByRole("textbox", { name: /What's on your mind/ }).fill(content);
	await dlg.getByRole("button", { name: "Post", exact: true }).click();
	if (!(await gone(dlg, 10000))) fail("composer did not close after Post");
}

// ---------------- chat & group helpers ----------------
const dmComposer = (p) => p.locator("form").filter({ has: p.getByRole("textbox", { name: "Type a message" }) }).last();

async function sendDm(page, text) {
	const box = dmComposer(page).getByRole("textbox", { name: "Type a message" });
	if (!(await visible(box, 10000))) fail("1-to-1 message composer not visible");
	await box.fill(text);
	await box.press("Enter");
}

async function sendGroupMessage(page, text) {
	const box = page.getByRole("textbox", { name: "Type a message" }).filter({ visible: true }).first();
	if (!(await visible(box, 10000))) fail("group message composer not visible");
	const ready = await poll(async () => !(await box.isDisabled()), 10000);
	if (!ready) fail("group message composer stayed disabled");
	await box.fill(text);
	await box.press("Enter");
}

async function openGroupSettings(page) {
	const optBtn = page.getByRole("button", { name: "Group options" }).filter({ visible: true }).first();
	if (!(await visible(optBtn, 8000))) fail("'Group options' button not visible");
	await optBtn.click();
	const settingsItem = page.getByRole("menuitem", { name: "Group settings" });
	if (!(await visible(settingsItem, 5000))) fail("'Group settings' menu item not visible");
	await settingsItem.click();
	const dlg = page.getByRole("dialog", { name: "Group settings" });
	if (!(await visible(dlg, 8000))) fail("'Group settings' dialog did not open");
	await poll(() => page.evaluate(() => JSON.stringify(window.history.state || "").includes("group-settings")), 3000);
	return dlg;
}

// ---------------- main ----------------
(async () => {
	const browser = await chromium.launch({ headless: !HEADED });
	const ctxM = await browser.newContext({ viewport: { width: 1280, height: 800 } });
	const ctxL = await browser.newContext({ viewport: { width: 1280, height: 800 } });
	const ctxZ = await browser.newContext({
		viewport: { width: 390, height: 844 },
		isMobile: true,
		hasTouch: true,
		deviceScaleFactor: 2,
		userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1",
	});
	const ctxAD = await browser.newContext({ viewport: { width: 1280, height: 800 } });

	M = await ctxM.newPage();
	L = await ctxL.newPage();
	Z = await ctxZ.newPage();
	AD = await ctxAD.newPage();
	await attach(M, "mia");
	await attach(L, "leo");
	await attach(Z, "zoe");
	await attach(AD, "ada");

	const ids = {};
	let groupId = "";
	const tempPngPath = path.join(os.tmpdir(), `journey-photo-${RUN}.png`);

	const MIA_BIO = `New to GMU badminton, love doubles [${RUN}]`;
	const POST_TEXT = `Anyone up for badminton at RAC tonight? [${RUN}]`;
	const COMMENT_TEXT = `I'm in! See you on court 2 [${RUN}]`;
	const DM1 = `Hey Leo, ready for singles tonight? [${RUN}]`;
	const DM2 = `Yes! Meet you at the RAC at 7 [${RUN}]`;
	const GROUP_NAME = `Friday rally [${RUN}]`;
	const GRP_TEXT = `Bringing extra shuttles for court 3 [${RUN}]`;
	const REPORT_REASON = `Off-topic test message [${RUN}]`;

	try {
		// ===== 1. Mia signs up, finishes welcome setup, lands on Home =====
		await step("j01_signup_and_welcome", async () => {
			ids.mia = await signUpUI(M, MIA);
			const ob = await onboardingUI(M);
			const onHome = await poll(async () => new URL(M.url()).pathname === "/", 10000);
			const greeting = await visible(M.getByRole("heading", { name: "Hi, Mia" }), 10000);
			const playingCard = await visible(M.getByRole("heading", { name: "Who's playing today" }), 10000);
			if (!onHome || !greeting || !playingCard) {
				fail(`Mia did not land on Home cleanly: url=${M.url()}, greeting=${greeting}, playingToday=${playingCard}`);
			}
			return `${MIA.email} (${ids.mia}); ${ob}; landed on Home ("Hi, Mia")`;
		});

		if (!ids.mia || rateLimited) {
			console.log("Mia account could not be created (or rate limited); skipping journey steps.");
		} else {
			// ===== 2. Mia edits her profile (skill level and short bio) =====
			await step("j02_edit_profile", async () => {
				await M.goto(`${WEB}/profile`);
				const editBtn = M.getByRole("button", { name: "Edit profile", exact: true });
				if (!(await visible(editBtn, 15000))) fail("'Edit profile' button not visible on Mia's profile");
				await editBtn.click();

				const bioBox = M.getByRole("textbox", { name: "Bio" });
				if (!(await visible(bioBox, 8000))) fail("Bio input not visible in General Info");
				await bioBox.fill(MIA_BIO);

				const settingsNav = M.getByRole("navigation", { name: "Settings sections" });
				await settingsNav.getByRole("button", { name: "Player Profile" }).click();

				const skillCombo = M.getByRole("combobox", { name: "Skill Level" });
				if (!(await visible(skillCombo, 6000))) fail("Skill Level select not visible in Player Profile");
				await skillCombo.click();
				await M.getByRole("option", { name: /B Level/ }).click();

				const putRes = M.waitForResponse((r) => r.url().includes("/api/profile") && r.request().method() === "PUT", { timeout: 15000 }).catch(() => null);
				await M.getByRole("button", { name: "Save Changes" }).click();
				const res = await putRes;
				if (!res || !res.ok()) fail(`PUT /api/profile failed: ${res ? res.status() : "no response"}`);

				const bioShown = await visible(M.getByText(MIA_BIO), 10000);
				const skillShown = await visible(M.getByText("B Level", { exact: true }), 10000);
				if (!bioShown || !skillShown) fail(`profile view missing updates immediately: bio=${bioShown}, skill=${skillShown}`);

				await M.reload();
				const bioReload = await visible(M.getByText(MIA_BIO), 15000);
				const skillReload = await visible(M.getByText("B Level", { exact: true }), 15000);
				if (!bioReload || !skillReload) fail(`profile updates did not persist after reload: bio=${bioReload}, skill=${skillReload}`);

				return `updated skill to B Level and bio; persisted after reload (PUT /api/profile -> ${res.status()})`;
			});

			// ===== 3. Mia uses "Who's playing today" on Home =====
			await step("j03_whos_playing_today", async () => {
				await M.goto(`${WEB}/`);
				const section = M.getByRole("region", { name: "Who's playing today" });
				if (!(await visible(section, 15000))) fail("'Who's playing today' card not visible on Home");

				const etaInput = section.getByLabel("Rough time (optional)");
				if (!(await visible(etaInput, 10000))) fail("'Rough time (optional)' input not visible");
				await etaInput.fill("7 PM");
				await section.getByRole("button", { name: "I'm going today" }).click();

				const goingStatus = await visible(section.getByRole("status").filter({ hasText: "You're going 7 PM." }), 10000);
				const goingList = section.getByRole("list", { name: "Going" });
				const listedGoing = await visible(goingList.getByText("Mia Chen (you)"), 10000);
				const etaListed = await visible(goingList.getByText(/7 PM/), 5000);
				if (!goingStatus || !listedGoing || !etaListed) {
					fail(`'Going' state failed: status=${goingStatus}, listed=${listedGoing}, eta=${etaListed}`);
				}

				const hereBtn = section.getByRole("button", { name: "I'm here now" });
				if (!(await visible(hereBtn, 8000))) fail("'I'm here now' button not visible after marking going");
				await hereBtn.click();

				const hereStatus = await visible(section.getByRole("status").filter({ hasText: "You're here. Have a good game!" }), 10000);
				const hereList = section.getByRole("list", { name: "Here now" });
				const listedHere = await visible(hereList.getByText("Mia Chen (you)"), 10000);
				if (!hereStatus || !listedHere) {
					fail(`'Here now' state failed: status=${hereStatus}, listedHere=${listedHere}`);
				}

				return "marked Going (7 PM), saw 'Mia Chen (you)' under Going, then marked 'I'm here now' and appeared under Here now";
			});

			// ===== 4. Mia posts in Community; Leo signs up, sees post & comments; Mia sees comment =====
			await step("j04_community_post_and_comment", async () => {
				ids.leo = await signUpUI(L, LEO);
				await onboardingUI(L);

				await gotoCommunity(M);
				await gotoCommunity(L);
				const apiHost = new URL(API).host;
				await poll(
					async () => diag.mia.sockets.some((u) => u.includes(apiHost)) && diag.leo.sockets.some((u) => u.includes(apiHost)),
					10000,
				);

				await createPost(M, { content: POST_TEXT });
				if (!(await visible(card(M, POST_TEXT), 10000))) fail("Mia's post did not appear in Mia's feed");

				// Leo sees Mia's post (check live first, reload as fallback and note which)
				const banner = L.getByRole("button", { name: "Load new posts" });
				const leoPostDirect = card(L, POST_TEXT);
				let leoPostHow = await poll(
					async () => ((await leoPostDirect.count()) ? "inline" : (await banner.isVisible().catch(() => false)) ? "banner" : null),
					LIVE_MS,
				);
				if (leoPostHow === "banner") {
					await banner.click();
				} else if (!leoPostHow) {
					await gotoCommunity(L);
					leoPostHow = "reload";
				}
				if (!(await visible(leoPostDirect, 10000))) fail(`Leo did not see Mia's post (tried ${leoPostHow})`);

				// Leo comments on Mia's post
				const leoCard = leoPostDirect.first();
				const leoPanel = commentsOf(leoCard);
				if (!(await leoPanel.getByRole("textbox", { name: "Write a comment" }).isVisible().catch(() => false))) {
					await leoCard.getByRole("button", { name: /^Comment/ }).click();
				}
				const commentBox = leoPanel.getByRole("textbox", { name: "Write a comment" });
				await commentBox.waitFor({ state: "visible", timeout: 8000 });
				await commentBox.fill(COMMENT_TEXT);
				await commentBox.press("Enter");
				if (!(await visible(leoPanel.getByText(COMMENT_TEXT), 8000))) fail("Leo's comment did not appear on Leo's screen");

				// Mia sees Leo's comment (check live first, then reload if needed; note which)
				let miaCommentHow = "";
				const miaCard = card(M, POST_TEXT).first();
				const miaPanel = commentsOf(miaCard);
				const countLive = await visible(miaCard.getByRole("button", { name: /^Comment \(1\)/ }), LIVE_MS);
				if (countLive) {
					if (!(await miaPanel.getByRole("textbox", { name: "Write a comment" }).isVisible().catch(() => false))) {
						await miaCard.getByRole("button", { name: /^Comment \(1\)/ }).click();
					}
					if (await visible(miaPanel.getByText(COMMENT_TEXT), 6000)) {
						miaCommentHow = "live (Comment (1) updated live and comment shown without reload)";
					}
				}
				if (!miaCommentHow) {
					await gotoCommunity(M);
					const miaCardAfter = card(M, POST_TEXT).first();
					const miaPanelAfter = commentsOf(miaCardAfter);
					await miaCardAfter.getByRole("button", { name: /^Comment/ }).click();
					if (!(await visible(miaPanelAfter.getByText(COMMENT_TEXT), 10000))) {
						fail("Mia did not see Leo's comment live or after reload");
					}
					miaCommentHow = "after reload (did not update live)";
				}

				return `Leo (${ids.leo}) saw post (${leoPostHow}) and commented; Mia saw comment ${miaCommentHow}`;
			});

			// ===== 5. Mia finds Leo in Players & sends friend request; Leo accepts; Mia <-> Zoe =====
			await step("j05_find_friends_players", async () => {
				if (!ids.leo || rateLimited) skip("Leo account missing or rate limited");
				ids.zoe = await signUpUI(Z, ZOE);
				await onboardingUI(Z);

				// Mia finds Leo in Players (/matchmaking) and sends a friend request
				await M.goto(`${WEB}/matchmaking`);
				const searchBox = M.getByRole("textbox", { name: "Search community members" });
				if (!(await visible(searchBox, 15000))) fail("Players search box not visible");
				await searchBox.fill(LEO.name);
				await searchBox.press("Enter");

				const addLeoBtn = M.getByRole("button", { name: new RegExp(`^Add friend for ${esc(LEO.name)}$`, "i") }).first();
				if (!(await visible(addLeoBtn, 15000))) fail(`'Add friend for ${LEO.name}' not visible in Players search results`);
				await addLeoBtn.click();

				const reqSent = await visible(M.getByRole("button", { name: new RegExp(`cancel friend request to ${esc(LEO.name)}`, "i") }), 10000);
				if (!reqSent) fail("Mia's button for Leo did not change to 'Request Sent'");

				// Leo accepts Mia's friend request
				await L.goto(`${WEB}/profile/${ids.mia}`);
				const acceptBtn = L.getByRole("button", { name: new RegExp(`Accept Request for ${esc(MIA.name)}`) }).first();
				if (!(await visible(acceptBtn, 15000))) fail(`Leo did not see 'Accept Request' on Mia's profile`);
				await acceptBtn.click();

				const leoSeesFriends = await visible(L.getByRole("button", { name: new RegExp(`^Friends for ${esc(MIA.name)}`) }), 10000);
				if (!leoSeesFriends) fail("Leo's button on Mia's profile did not switch to 'Friends'");

				// Both see each other as friends
				await M.goto(`${WEB}/profile/${ids.leo}`);
				const miaSeesFriends = await visible(M.getByRole("button", { name: new RegExp(`^Friends for ${esc(LEO.name)}`) }), 15000);
				if (!miaSeesFriends) fail("Mia does not see 'Friends' on Leo's profile");

				await L.goto(`${WEB}/profile?tab=friends`);
				const leoFriendListHasMia = await visible(L.getByTestId(`friend-row-${ids.mia}`), 15000);
				if (!leoFriendListHasMia) fail("Mia not shown in Leo's Friends tab");

				// Mia <-> Zoe using makeFriends helper
				const mz = await makeFriends(M, MIA, ids.mia, Z, ZOE, ids.zoe);

				const apiHost = new URL(API).host;
				const socketsOk = await poll(
					async () =>
						diag.mia.sockets.some((u) => u.includes(apiHost)) &&
						diag.leo.sockets.some((u) => u.includes(apiHost)) &&
						diag.zoe.sockets.some((u) => u.includes(apiHost)),
					10000,
				);
				if (!socketsOk) {
					fail(`websockets missing: mia=${diag.mia.sockets.length}, leo=${diag.leo.sockets.length}, zoe=${diag.zoe.sockets.length}`);
				}

				return `Mia found Leo in Players and sent request; Leo accepted; both see Friends (and Leo's Friends tab lists Mia); ${mz}; Zoe (${ids.zoe})`;
			});

			// ===== 6. Mia and Leo chat one-to-one live =====
			await step("j06_one_to_one_chat", async () => {
				if (!ids.leo) skip("Leo account missing");
				await M.goto(`${WEB}/messages?userId=${ids.leo}`);
				await L.goto(`${WEB}/messages?userId=${ids.mia}`);
				if (!(await visible(dmComposer(M).getByRole("textbox", { name: "Type a message" }), 15000))) fail("Mia's 1-on-1 chat composer not ready");
				if (!(await visible(dmComposer(L).getByRole("textbox", { name: "Type a message" }), 15000))) fail("Leo's 1-on-1 chat composer not ready");

				await sendDm(M, DM1);
				if (!(await visible(M.getByText(DM1), 8000))) fail("Mia did not see her own 1-on-1 message");
				if (!(await visible(L.getByText(DM1), LIVE_MS))) fail("Leo did not receive Mia's 1-on-1 message live");

				await sendDm(L, DM2);
				if (!(await visible(L.getByText(DM2), 8000))) fail("Leo did not see his own reply");
				if (!(await visible(M.getByText(DM2), LIVE_MS))) fail("Mia did not receive Leo's reply live");

				return "Mia sent DM1 -> Leo received live -> Leo replied DM2 -> Mia received live";
			});

			// ===== 7. Mia creates a group with Leo & Zoe; Zoe (phone) opens full screen; Mia sends text & photo =====
			await step("j07_group_chat_text_and_photo", async () => {
				if (!ids.leo || !ids.zoe) skip("Leo or Zoe missing");
				await M.goto(`${WEB}/messages`);
				const newGroupBtn = M.getByRole("button", { name: "New group" });
				if (!(await visible(newGroupBtn, 15000))) fail("'New group' button not visible on /messages");
				await newGroupBtn.click();

				const dlg = M.getByRole("dialog", { name: "New group" });
				if (!(await visible(dlg, 8000))) fail("'New group' dialog did not open");

				const searchFriends = dlg.getByLabel("Search friends");
				if (!(await visible(searchFriends, 15000))) fail("'Search friends' input not visible (friends may not have loaded)");

				await searchFriends.fill("Leo");
				const leoBox = dlg.getByRole("checkbox", { name: LEO.name });
				if (!(await visible(leoBox, 6000))) fail(`'${LEO.name}' checkbox not found`);
				await leoBox.click();
				if (!(await leoBox.isChecked())) fail(`'${LEO.name}' checkbox did not become checked`);

				await searchFriends.fill("Zoe");
				const zoeBox = dlg.getByRole("checkbox", { name: ZOE.name });
				if (!(await visible(zoeBox, 6000))) fail(`'${ZOE.name}' checkbox not found`);
				await zoeBox.click();
				if (!(await zoeBox.isChecked())) fail(`'${ZOE.name}' checkbox did not become checked`);

				await dlg.getByLabel(/Group name/i).fill(GROUP_NAME);
				const createBtn = dlg.getByRole("button", { name: "Create group" });
				if (await createBtn.isDisabled()) fail("'Create group' stayed disabled after picking 2 friends");
				await createBtn.click();

				await M.waitForURL(/\/messages\?group=[a-f0-9]+/i, { timeout: 15000 });
				groupId = new URL(M.url()).searchParams.get("group") || "";
				if (!groupId) fail(`URL missing group id: ${M.url()}`);
				if (!(await visible(M.getByRole("heading", { name: GROUP_NAME }), 10000))) fail(`group header '${GROUP_NAME}' not visible for Mia`);

				// Zoe (phone) opens the group full screen from inbox
				await Z.goto(`${WEB}/messages`);
				const zoeRow = Z.getByRole("button", { name: new RegExp(`^Group chat ${esc(GROUP_NAME)}`) });
				if (!(await visible(zoeRow, 15000))) fail(`Zoe's phone inbox did not show 'Group chat ${GROUP_NAME}'`);
				await zoeRow.click();
				await Z.waitForURL(/\/messages\?group=[a-f0-9]+/i, { timeout: 10000 });
				if (!(await visible(Z.getByRole("heading", { name: GROUP_NAME }), 10000))) fail("Zoe's phone did not show group header");
				const inboxHidden = await gone(Z.getByTestId("mobile-inbox"), 5000);
				const zoeLog = Z.getByRole("log").filter({ visible: true }).first();
				if (!(await visible(zoeLog, 10000))) fail("Zoe's phone group message log not visible");

				const fsCheck = await zoeLog.evaluate((el) => {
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
					fail(`group did not open full screen on Zoe's phone: inboxHidden=${inboxHidden}, layout=${JSON.stringify(fsCheck)}`);
				}

				// Leo also opens the group so he's in it for later live checks
				await L.goto(`${WEB}/messages`);
				const leoRow = L.getByRole("button", { name: new RegExp(`^Group chat ${esc(GROUP_NAME)}`) });
				if (await visible(leoRow, 12000)) {
					await leoRow.click();
					await L.waitForURL(/\/messages\?group=[a-f0-9]+/i, { timeout: 10000 }).catch(() => {});
					await visible(L.getByRole("textbox", { name: "Type a message" }), 8000);
				}

				// Mia sends a text message
				await sendGroupMessage(M, GRP_TEXT);
				if (!(await visible(M.getByRole("log").getByText(GRP_TEXT), 8000))) fail("Mia did not see her own group text");
				if (!(await visible(Z.getByRole("log").getByText(GRP_TEXT), LIVE_MS))) fail("Zoe did not see Mia's group text live");

				// Mia generates a temp PNG and sends a photo
				makeTempPng(tempPngPath, 16, 16);
				const attachBtn = M.getByRole("button", { name: "Attach photo or image" }).filter({ visible: true }).first();
				if (!(await visible(attachBtn, 8000))) fail("'Attach photo or image' button not visible in group chat");
				const fileInput = M.locator('form input[type="file"][accept*="image/"]').first();

				const uploadPromise = M.waitForResponse((r) => r.url().includes("/api/upload/image") && r.request().method() === "POST", { timeout: 20000 }).catch(() => null);
				const msgPromise = M.waitForResponse((r) => r.url().includes(`/api/groups/${groupId}/messages`) && r.request().method() === "POST", { timeout: 20000 }).catch(() => null);
				await fileInput.setInputFiles(tempPngPath);

				const uploadRes = await uploadPromise;
				if (!uploadRes) fail("photo upload did not send POST /api/upload/image");
				if (!uploadRes.ok()) {
					const body = await uploadRes.text().catch(() => "");
					fail(`POST /api/upload/image failed (${uploadRes.status()}): ${body.slice(0, 250)}`);
				}
				const msgRes = await msgPromise;
				if (!msgRes || !msgRes.ok()) {
					const body = msgRes ? await msgRes.text().catch(() => "") : "no request";
					fail(`POST /api/groups/${groupId}/messages for photo failed (${msgRes ? msgRes.status() : "none"}): ${body.slice(0, 250)}`);
				}

				const miaPhoto = await visible(M.getByRole("log").getByRole("button", { name: /View photo from You/ }), 10000);
				const zoePhoto = await visible(Z.getByRole("log").getByRole("button", { name: new RegExp(`View photo from ${esc(MIA.name)}`) }), LIVE_MS);
				if (!miaPhoto || !zoePhoto) {
					fail(`group photo bubble missing: miaPhoto=${miaPhoto}, zoePhoto=${zoePhoto}`);
				}

				return `group ${groupId} created; Zoe opened full screen (${fsCheck.width}x${fsCheck.height}); text & photo delivered live to Zoe`;
			});

			// ===== 8. Zoe reports Mia's text message in the group with a reason =====
			await step("j08_zoe_reports_group_message", async () => {
				if (!groupId) skip("group was not created");
				const bubble = Z.getByRole("log").getByRole("button", { name: new RegExp(`${esc(MIA.name)}: ${esc(GRP_TEXT)}`) }).first();
				if (!(await visible(bubble, 10000))) fail("Mia's text message not visible in Zoe's group chat");
				await bubble.scrollIntoViewIfNeeded();

				const reportDlg = Z.getByRole("dialog", { name: "Report this message?" });
				await bubble.click({ button: "right" }).catch(() => {});
				if (!(await visible(reportDlg, 2500))) {
					await bubble.dispatchEvent("contextmenu");
				}
				if (!(await visible(reportDlg, 6000))) fail("'Report this message?' dialog did not open on Zoe's phone");

				const reasonBox = reportDlg.getByLabel("What's wrong? (optional)");
				await reasonBox.fill(REPORT_REASON);
				await reportDlg.getByRole("button", { name: "Report", exact: true }).click();

				const confirmed = await visible(Z.getByText(/Thanks\. An admin will look at it\./i), 8000);
				const dlgClosed = await gone(reportDlg, 8000);
				await poll(() => Z.evaluate(() => !JSON.stringify(window.history.state || "").includes('"report"')), 3000);
				if (!confirmed || !dlgClosed) fail(`report submission check failed: confirmed=${confirmed}, dlgClosed=${dlgClosed}`);

				return `Zoe reported Mia's message with reason "${REPORT_REASON}"`;
			});

			// ===== 9. Ada (admin) reviews reported message, reads group with reason, sees "Reported", censors it =====
			await step("j09_admin_reviews_and_censors_group_message", async () => {
				if (!groupId || rateLimited) skip("group missing or rate limited");
				ids.ada = await signUpUI(AD, ADA);
				await onboardingUI(AD);
				await promoteAdminInLocalDb(ids.ada);
				await loginUI(AD, ADA);

				const adaUser = await userOf(AD);
				if (adaUser?.role !== "admin") fail(`Ada role after DB promotion + login is '${adaUser?.role}', expected 'admin'`);

				// Open Admin > Group chats via UI navigation
				const adminNavLink = AD.getByRole("link", { name: "Admin panel" }).filter({ visible: true }).first();
				if (!(await visible(adminNavLink, 10000))) fail("'Admin panel' link not visible in SideNav for Ada");
				await adminNavLink.click();
				await AD.waitForURL(/\/admin\/?$/, { timeout: 10000 });

				const groupChatsLink = AD.getByRole("link", { name: /Group chats/ }).filter({ visible: true }).first();
				if (!(await visible(groupChatsLink, 10000))) fail("'Group chats' link not visible in Admin menu");
				await groupChatsLink.click();
				await AD.waitForURL(/\/admin\/group-chats/, { timeout: 10000 });

				// Find and select Mia's reported message in the queue
				const queueList = AD.getByRole("list", { name: "Reported group messages" });
				if (!(await visible(queueList, 15000))) fail("'Reported group messages' queue did not render");
				const rowBtn = queueList.getByRole("button", { name: new RegExp(esc(GROUP_NAME)) }).first();
				if (!(await visible(rowBtn, 10000))) fail(`reported message for '${GROUP_NAME}' not listed in Admin > Group chats`);
				await rowBtn.click();

				// Verify Zoe's reason is shown in Details
				const details = AD.getByRole("region", { name: "Details" });
				const reasonVisible = await visible(details.getByText(REPORT_REASON, { exact: false }), 8000);
				if (!reasonVisible) fail(`Zoe's report reason "${REPORT_REASON}" not visible in Details panel`);

				// Click "Read the group" and submit a reason
				await details.getByRole("button", { name: "Read the group" }).click();
				const reasonDlg = AD.getByRole("dialog", { name: new RegExp(`Read ${esc(GROUP_NAME)}\\?`) });
				if (!(await visible(reasonDlg, 8000))) fail("'Read <group>?' reason dialog did not open");
				await reasonDlg.getByLabel("Why do you need to read it?").fill("Reviewing member report in group chat");
				await reasonDlg.getByRole("button", { name: "Open group" }).click();

				// GroupChatViewer opens; verify reported message is labelled "Reported" and censor it
				const viewer = AD.getByRole("dialog", { name: GROUP_NAME });
				if (!(await visible(viewer, 12000))) fail(`GroupChatViewer dialog '${GROUP_NAME}' did not open`);

				const msgItem = viewer.getByRole("list", { name: "Messages" }).locator("li").filter({ hasText: GRP_TEXT }).first();
				if (!(await visible(msgItem, 10000))) fail(`reported message "${GRP_TEXT}" not visible in GroupChatViewer`);
				const reportedChip = await visible(msgItem.getByText("Reported", { exact: true }), 5000);
				if (!reportedChip) fail("reported message is not labelled 'Reported' in GroupChatViewer");

				await msgItem.getByRole("button", { name: /^Censor/ }).click();
				const confirmDlg = AD.getByRole("dialog", { name: "Censor this message?" });
				if (!(await visible(confirmDlg, 6000))) fail("'Censor this message?' confirmation dialog did not open");
				await confirmDlg.getByRole("button", { name: "Censor", exact: true }).click();
				if (!(await gone(confirmDlg, 10000))) fail("'Censor this message?' dialog did not close");

				// Verify viewer updated and close viewer
				const viewerCensored = await visible(viewer.getByText("Censored", { exact: true }), 8000);
				await viewer.getByRole("button", { name: "Close group" }).click();
				await gone(viewer, 8000);

				// Mia and Zoe see the censored message removed live
				const miaRemoved = await gone(M.getByRole("log").getByText(GRP_TEXT), LIVE_MS);
				const zoeRemoved = await gone(Z.getByRole("log").getByText(GRP_TEXT), LIVE_MS);
				if (!miaRemoved || !zoeRemoved) {
					fail(`censored message not removed live: miaRemoved=${miaRemoved}, zoeRemoved=${zoeRemoved}`);
				}

				return `Ada (${ids.ada}) saw Zoe's reason, opened group with reason, saw 'Reported' chip, censored (viewer=${viewerCensored}); removed live for Mia and Zoe`;
			});

			// ===== 10. Mia leaves the group from its settings; Leo and Zoe see the note =====
			await step("j10_mia_leaves_group", async () => {
				if (!groupId) skip("group missing");
				// Ensure Leo has the group open so he receives the leave note live
				if (!L.url().includes(`group=${groupId}`)) {
					await L.goto(`${WEB}/messages?group=${groupId}`);
					await visible(L.getByRole("log"), 10000);
				}

				const dlg = await openGroupSettings(M);
				await dlg.getByRole("button", { name: "Leave group" }).click();

				const confirmDlg = M.getByRole("dialog", { name: "Leave group?" });
				if (!(await visible(confirmDlg, 6000))) fail("'Leave group?' confirmation dialog did not open");
				await confirmDlg.getByRole("button", { name: "Leave", exact: true }).click();

				const miaBackOnInbox = await poll(async () => {
					const u = new URL(M.url());
					return u.pathname === "/messages" && !u.searchParams.get("group");
				}, 12000);
				const miaGroupGone = await gone(M.getByRole("button", { name: new RegExp(`^Group chat ${esc(GROUP_NAME)}`) }), LIVE_MS);

				const leaveNote = `${MIA.name} left the group`;
				const leoSawNote = await visible(L.getByRole("log").getByText(leaveNote), LIVE_MS);
				const zoeSawNote = await visible(Z.getByRole("log").getByText(leaveNote), LIVE_MS);

				if (!miaBackOnInbox || !miaGroupGone || !leoSawNote || !zoeSawNote) {
					fail(`leave check failed: miaBackOnInbox=${miaBackOnInbox} (${M.url()}), miaGroupGone=${miaGroupGone}, leoSawNote=${leoSawNote}, zoeSawNote=${zoeSawNote}`);
				}

				return `Mia left from settings; returned to /messages; Leo and Zoe both saw "${leaveNote}" live`;
			});

			// ===== 11. Mia deletes her account from Settings; signed out; Leo's friends & chats updated =====
			await step("j11_mia_deletes_account", async () => {
				if (rateLimited) skip("rate limited");
				await M.goto(`${WEB}/profile`);
				const editBtn = M.getByRole("button", { name: "Edit profile", exact: true });
				if (!(await visible(editBtn, 15000))) fail("'Edit profile' button not visible on Mia's profile");
				await editBtn.click();

				const settingsNav = M.getByRole("navigation", { name: "Settings sections" });
				await settingsNav.getByRole("button", { name: "Data & Privacy" }).click();

				const deleteBtn = M.getByRole("button", { name: "Delete my account" });
				if (!(await visible(deleteBtn, 12000))) fail("'Delete my account' button did not appear in Data & Privacy");
				await deleteBtn.click();

				const dlg = M.getByRole("dialog", { name: "Delete your account?" });
				if (!(await visible(dlg, 8000))) fail("'Delete your account?' dialog did not open");

				await dlg.getByLabel("Your email").fill(MIA.email);
				await dlg.getByLabel("Password").fill(PASSWORD);

				const delPromise = M.waitForResponse((r) => r.url().includes("/api/auth/account") && r.request().method() === "DELETE", { timeout: 30000 }).catch(() => null);
				await dlg.getByRole("button", { name: "Delete permanently" }).click();
				const delRes = await delPromise;
				if (!delRes) fail("DELETE /api/auth/account was not sent");
				if (delRes.status() === 429) {
					rateLimited = true;
					fail("Too many attempts (429) on DELETE /api/auth/account");
				}
				if (!delRes.ok()) {
					const body = await delRes.text().catch(() => "");
					fail(`DELETE /api/auth/account failed (${delRes.status()}): ${body.slice(0, 250)}`);
				}

				// Mia ends up signed out on "/"
				const signedOut = await poll(async () => {
					const state = await M.evaluate(() => ({
						user: localStorage.getItem("user"),
						token: localStorage.getItem("accessToken"),
						path: window.location.pathname,
					}));
					return state.user === null && state.token === null && state.path === "/";
				}, 15000);
				if (!signedOut) fail(`Mia did not end up signed out at /: url=${M.url()}, user=${JSON.stringify(await userOf(M))}`);
				const landingSignUp = await visible(M.getByRole("link", { name: /Sign up/i }).or(M.getByRole("button", { name: /Sign up/i })), 8000);

				// Per server/services/accountDeletion.js + server/routes/messages.js + client/src/pages/Messages.jsx:
				// 1) Mia is removed from Leo's friend list.
				await L.goto(`${WEB}/profile?tab=friends`);
				await visible(L.getByRole("heading", { name: "Friends" }), 15000);
				await sleep(800);
				const miaStillFriend = (await L.getByTestId(`friend-row-${ids.mia}`).count()) > 0;
				const miaNameInFriends = (await L.getByRole("link", { name: MIA.name }).filter({ visible: true }).count()) > 0;
				if (miaStillFriend || miaNameInFriends) {
					fail(`Mia still appears in Leo's friend list: row=${miaStillFriend}, link=${miaNameInFriends}`);
				}

				// 2) Direct messages stay with Mia shown as "Unavailable user", composer replaced by unavailable notice.
				await L.goto(`${WEB}/messages`);
				const unavailRow = L.getByRole("button", { name: "Conversation with Unavailable user" }).first();
				const miaActiveRow = L.getByRole("button", { name: `Conversation with ${MIA.name}` });
				const hasUnavailRow = await visible(unavailRow, 15000);
				const hasMiaActiveRow = (await miaActiveRow.filter({ visible: true }).count()) > 0;
				if (!hasUnavailRow || hasMiaActiveRow) {
					fail(`Leo's /messages inbox wrong after deletion: hasUnavailRow=${hasUnavailRow}, hasMiaActiveRow=${hasMiaActiveRow}`);
				}

				await unavailRow.click();
				const historyKept = await visible(L.getByText(DM1), 10000);
				const cantReplyNotice = await visible(L.getByText("This account is no longer available. You can't reply."), 10000);
				const composerGone = (await L.getByRole("textbox", { name: "Type a message" }).filter({ visible: true }).count()) === 0;
				if (!historyKept || !cantReplyNotice || !composerGone) {
					fail(`Leo's 1-on-1 chat with deleted Mia wrong: historyKept=${historyKept}, cantReplyNotice=${cantReplyNotice}, composerGone=${composerGone}`);
				}

				return `Mia deleted account (200) and signed out (landingSignUp=${landingSignUp}); removed from Leo's Friends; Leo's chat shows 'Unavailable user' with DM history kept and reply disabled`;
			});
		}

		// ===== 12. End checks (like groups.cjs) =====
		await step("j12_no_requests_to_non_local_sites", async () => {
			const allBlocked = [
				...diag.mia.blockedExternal,
				...diag.leo.blockedExternal,
				...diag.zoe.blockedExternal,
				...diag.ada.blockedExternal,
			];
			const hosts = [...new Set(allBlocked.map((u) => { try { return new URL(u).hostname; } catch { return u; } }))];
			const live = allBlocked.filter((u) => /onrender\.com|gmu-badminton/i.test(u));
			if (live.length) fail(`app tried to reach the live site (blocked by harness): ${[...new Set(live)].slice(0, 5).join(", ")}`);
			return `0 live-site requests; external requests blocked: ${allBlocked.length}${hosts.length ? ` (hosts: ${hosts.join(", ")})` : ""}`;
		});

		// Environment noise (not app bugs): absent local Java court service on :8081 and aborted external resources.
		const envNoise = (t) => /ERR_FAILED|net::ERR_|Failed to load resource|Failed to fetch RAC schedule/.test(t);
		for (const who of ["mia", "leo", "zoe", "ada"]) {
			const d = diag[who];
			d.environmentNoise = {
				javaCourtService8081: d.failed.filter((x) => /:8081\//.test(x.url)).length,
				consoleNetworkNoise: d.console.filter((e) => envNoise(e.text)).length,
			};
			await step(`j12_${who}_no_console_errors`, async () => {
				const errs = d.console.filter((e) => !envNoise(e.text));
				const uniq = [...new Map(errs.map((e) => [e.text.slice(0, 120), e])).values()];
				if (errs.length) {
					fail(`${errs.length} console errors (${uniq.length} distinct): ${uniq.slice(0, 5).map((e) => `[step ${e.step}] ${e.text.slice(0, 200)}`).join(" || ")}`);
				}
				return `none (ignored environment noise: ${d.environmentNoise.consoleNetworkNoise})`;
			});
			await step(`j12_${who}_no_unexpected_failed_requests`, async () => {
				const f = d.failed.filter((x) => !/:8081\//.test(x.url));
				if (f.length) {
					fail(`${f.length} failed: ${f.slice(0, 8).map((x) => `[step ${x.step}] ${x.status} ${x.method} ${x.url}`).join(" || ")}`);
				}
				return `no local API request returned >= 400 (ignored ${d.environmentNoise.javaCourtService8081} calls to :8081)`;
			});
		}
	} finally {
		fs.rmSync(tempPngPath, { force: true });
		await browser.close();
	}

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
		accounts: { mia: MIA.email, leo: LEO.email, zoe: ZOE.email, ada: ADA.email, password: PASSWORD, ids },
		groupId,
		rateLimited,
		summary,
		steps: results,
		diagnostics: diag,
	};
	fs.writeFileSync(path.join(HERE, "journey-report.json"), JSON.stringify(out, null, 2));
	console.log(`PASS ${summary.pass} / FAIL ${summary.fail} / SKIP ${summary.skip}`);
	process.exit(summary.fail ? 1 : 0);
})().catch((e) => {
	console.error("journey.cjs crashed:", e);
	try {
		fs.writeFileSync(path.join(HERE, "journey-report.json"), JSON.stringify({ crashed: String(e.stack || e), steps: results, diagnostics: diag }, null, 2));
	} catch {
		/* ignore */
	}
	process.exit(1);
});
