/**
 * Showcase Demo Clip Recorder (GMU Badminton App)
 * ===============================================
 * Records short (6-10s), muted looping demo clips, representative JPEG posters,
 * and a hero screenshot for the signed-out showcase landing page using ONLY
 * fictional seed data on a throwaway local stack. No real member data and no
 * production URLs are ever touched.
 *
 * Usage:
 *   node test-automation/showcase/record-clips.cjs
 *
 * Environment overrides:
 *   WEB_PORT   Vite dev server port (default: 5195)
 *   API_PORT   Express API port     (default: 5219)
 *   HEADED     Set to "1" to watch the browser while recording
 *
 * Outputs (written under client/public/showcase/):
 *   - hero.jpg
 *   - clips/rac-courts.webm            + clips/rac-courts-poster.jpg
 *   - clips/partners-friends.webm      + clips/partners-friends-poster.jpg
 *   - clips/messenger-chat.webm        + clips/messenger-chat-poster.jpg
 *   - clips/tournaments.webm           + clips/tournaments-poster.jpg
 *
 * Lifecycle:
 *   1. Reuses a local stack already serving on API_PORT + WEB_PORT, or spawns
 *      `test-automation/two-bots/run-all.cjs --serve` as a child process.
 *   2. Seeds 6 fictional players, friendships, 1 pending friend request, club
 *      announcements, 7 community posts with reactions/comments, 2 chat threads,
 *      and 6 sample upcoming tournaments (via real APIs; mongoose only for
 *      admin promotion and sample tournaments).
 *   3. Records 4 desktop (1280x800, 1x scale, light mode) WebM clips with a
 *      visible smooth cursor, plus JPEG posters and the Community hero image.
 *   4. Stops the local stack if this script started it, and prints file sizes.
 */

const fs = require("fs");
const path = require("path");
const http = require("http");
const os = require("os");
const { spawn, execSync } = require("child_process");

const { chromium } = require("@playwright/test");

const HERE = __dirname;
const REPO = process.env.REPO || path.resolve(HERE, "..", "..");
const TWO_BOTS_DIR = path.join(REPO, "test-automation", "two-bots");
const MONGO_URI_FILE = path.join(TWO_BOTS_DIR, "mongo-uri.txt");

const API_PORT = Number(process.env.API_PORT || 5219);
const WEB_PORT = Number(process.env.WEB_PORT || 5195);
const API_URL = `http://localhost:${API_PORT}`;
const WEB_URL = `http://localhost:${WEB_PORT}`;
const HEADED = process.env.HEADED === "1";

const SHOWCASE_DIR = path.join(REPO, "client", "public", "showcase");
const CLIPS_DIR = path.join(SHOWCASE_DIR, "clips");
const TMP_VIDEO_DIR = path.join(os.tmpdir(), `gmu-showcase-clips-${Date.now()}`);
const STACK_LOG = path.join(os.tmpdir(), "gmu-showcase-stack.log");

const DEMO_PASSWORD = "DemoPass!2026";
const MAX_CLIP_BYTES = 2.5 * 1024 * 1024; // 2.5 MB soft cap

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function log(...args) {
	console.log("[showcase]", ...args);
}

// ---------------------------------------------------------------------------
// Stack lifecycle helpers
// ---------------------------------------------------------------------------

function httpGet(url) {
	return new Promise((resolve) => {
		const req = http.get(url, (res) => {
			let body = "";
			res.on("data", (d) => (body += d));
			res.on("end", () => resolve({ status: res.statusCode, body }));
		});
		req.on("error", () => resolve({ status: 0, body: "" }));
		req.setTimeout(4000, () => {
			req.destroy();
			resolve({ status: 0, body: "" });
		});
	});
}

async function waitForHttp(url, okFn, timeoutMs, label) {
	const deadline = Date.now() + timeoutMs;
	while (Date.now() < deadline) {
		const res = await httpGet(url);
		if (okFn(res)) return res;
		await sleep(800);
	}
	throw new Error(`${label}: ${url} was not ready within ${timeoutMs}ms`);
}

let stackChild = null;
let startedStack = false;

async function ensureLocalStack() {
	const [apiUp, webUp] = await Promise.all([
		httpGet(`${API_URL}/api/status`).then((r) => r.status === 200),
		httpGet(`${WEB_URL}/`).then((r) => r.status === 200),
	]);

	if (apiUp && webUp) {
		log(`Reusing running stack at ${WEB_URL} and ${API_URL}`);
		return;
	}

	log(`Starting throwaway local stack (WEB_PORT=${WEB_PORT}, API_PORT=${API_PORT})...`);
	const logStream = fs.createWriteStream(STACK_LOG);
	stackChild = spawn(
		process.execPath,
		[path.join(TWO_BOTS_DIR, "run-all.cjs"), "--serve"],
		{
			cwd: TWO_BOTS_DIR,
			env: {
				...process.env,
				REPO,
				API_PORT: String(API_PORT),
				WEB_PORT: String(WEB_PORT),
			},
			stdio: ["pipe", "pipe", "pipe"],
			windowsHide: true,
		}
	);
	startedStack = true;

	stackChild.stdout.pipe(logStream);
	stackChild.stderr.pipe(logStream);

	let exitedEarly = null;
	stackChild.on("exit", (code) => {
		exitedEarly = code;
	});

	const waitUntilReady = async () => {
		const deadline = Date.now() + 240000;
		while (Date.now() < deadline) {
			if (exitedEarly !== null) {
				throw new Error(
					`run-all.cjs exited early with code ${exitedEarly}. See ${STACK_LOG}`
				);
			}
			const [a, w] = await Promise.all([
				httpGet(`${API_URL}/api/status`),
				httpGet(`${WEB_URL}/`),
			]);
			if (a.status === 200 && w.status === 200 && fs.existsSync(MONGO_URI_FILE)) {
				return;
			}
			await sleep(1000);
		}
		throw new Error(`Timed out waiting for local stack (${API_URL}, ${WEB_URL})`);
	};

	await waitUntilReady();
	log(`Local stack ready: ${WEB_URL} & ${API_URL}`);
}

async function stopLocalStack() {
	if (!startedStack || !stackChild) return;
	const child = stackChild;
	stackChild = null;
	if (child.exitCode !== null) return;

	log(`Stopping local stack (pid ${child.pid})...`);
	try {
		if (process.platform === "win32") {
			execSync(`taskkill /pid ${child.pid} /T /F`, { stdio: "ignore" });
		} else {
			child.kill("SIGINT");
			await sleep(1500);
			if (child.exitCode === null) child.kill("SIGKILL");
		}
	} catch {
		// Process already gone
	}
}

// ---------------------------------------------------------------------------
// API & Mongoose helpers
// ---------------------------------------------------------------------------

async function apiJson(method, endpoint, { token, body } = {}) {
	const headers = { "Content-Type": "application/json" };
	if (token) headers.Authorization = `Bearer ${token}`;
	const res = await fetch(`${API_URL}${endpoint}`, {
		method,
		headers,
		body: body !== undefined ? JSON.stringify(body) : undefined,
	});
	const text = await res.text();
	let data = null;
	try {
		data = text ? JSON.parse(text) : null;
	} catch {
		data = text;
	}
	return { ok: res.ok, status: res.status, data };
}

function loadMongoose() {
	const mongoosePath = require.resolve("mongoose", {
		paths: [path.join(REPO, "server"), REPO],
	});
	return require(mongoosePath);
}

// ---------------------------------------------------------------------------
// Fictional data seeding
// ---------------------------------------------------------------------------

const PLAYERS = [
	{
		key: "maya",
		firstName: "Maya",
		lastName: "Chen",
		email: "maya.chen@example.com",
		skillLevel: "B Level",
		preferredPlay: "Doubles",
		racket: "Yonex Astrox 88D Pro",
		bio: "Doubles player at the RAC most Tue/Thu evenings. Always up for rallies.",
		homeUniversity: "George Mason University",
	},
	{
		key: "jordan",
		firstName: "Jordan",
		lastName: "Lee",
		email: "jordan.lee@example.com",
		skillLevel: "B Level",
		preferredPlay: "Mixed",
		racket: "Victor Thruster F",
		bio: "GMU club organizer & mixed doubles regular. Ask me about Friday drop-in!",
		homeUniversity: "George Mason University",
		isAdmin: true,
	},
	{
		key: "priya",
		firstName: "Priya",
		lastName: "Patel",
		email: "priya.patel@example.com",
		skillLevel: "C Level",
		preferredPlay: "Singles",
		racket: "Li-Ning Windstorm 72",
		bio: "Working on net shots and footwork. Usually at Linn Gym after 5pm.",
		homeUniversity: "George Mason University",
	},
	{
		key: "alex",
		firstName: "Alex",
		lastName: "Kim",
		email: "alex.kim@example.com",
		skillLevel: "C Level",
		preferredPlay: "Doubles",
		racket: "Yonex Nanoflare 700",
		bio: "Fast flat drives and weekend open tournaments around Northern Virginia.",
		homeUniversity: "George Mason University",
	},
	{
		key: "sam",
		firstName: "Sam",
		lastName: "Rivera",
		email: "sam.rivera@example.com",
		skillLevel: "D Level",
		preferredPlay: "Any",
		racket: "Yonex Voltric Lite",
		bio: "Picked up badminton this semester and loving the weekly club sessions!",
		homeUniversity: "George Mason University",
	},
	{
		key: "taylor",
		firstName: "Taylor",
		lastName: "Nguyen",
		email: "taylor.nguyen@example.com",
		skillLevel: "B Level",
		preferredPlay: "Doubles",
		racket: "Victor Auraspeed 90K",
		bio: "Looking for steady doubles partners for spring regional opens.",
		homeUniversity: "George Mason University",
	},
];

async function seedAllData() {
	log("Seeding fictional players, posts, friends, chats, announcements, and tournaments...");
	const users = {};

	// 1. Register (or login if stack was reused) 6 fictional players via API
	for (const p of PLAYERS) {
		let res = await apiJson("POST", "/api/auth/register", {
			body: {
				firstName: p.firstName,
				lastName: p.lastName,
				email: p.email,
				password: DEMO_PASSWORD,
				skillLevel: p.skillLevel,
			},
		});
		if (!res.ok && res.status === 400) {
			res = await apiJson("POST", "/api/auth/login", {
				body: { email: p.email, password: DEMO_PASSWORD },
			});
		}
		if (!res.ok || !res.data?.accessToken) {
			throw new Error(`Failed to register/login ${p.email}: ${res.status} ${JSON.stringify(res.data)}`);
		}
		const { accessToken, refreshToken, user } = res.data;
		users[p.key] = {
			...p,
			id: String(user.id || user._id),
			name: user.name || `${p.firstName} ${p.lastName}`,
			token: accessToken,
			refreshToken,
			user,
		};

		// Populate profile fields & mark onboardingComplete = true via PUT /api/profile
		const profRes = await apiJson("PUT", "/api/profile", {
			token: accessToken,
			body: {
				firstName: p.firstName,
				lastName: p.lastName,
				name: `${p.firstName} ${p.lastName}`,
				skillLevel: p.skillLevel,
				preferredPlay: p.preferredPlay,
				racket: p.racket,
				bio: p.bio,
				homeUniversity: p.homeUniversity,
				onboardingComplete: true,
			},
		});
		if (!profRes.ok) {
			throw new Error(`Failed to update profile for ${p.email}: ${profRes.status} ${JSON.stringify(profRes.data)}`);
		}
		users[p.key].user = {
			...users[p.key].user,
			onboardingComplete: true,
			homeUniversity: p.homeUniversity,
			skillLevel: p.skillLevel,
			preferredPlay: p.preferredPlay,
			racket: p.racket,
			bio: p.bio,
		};
	}

	// 2. Friendships via API
	// Maya is friends with Jordan and Priya (so both appear in Maya's chat & friends list).
	// Alex and Taylor are NOT yet friends with Maya (so both appear side-by-side on Players
	// under "People You May Know" and "All Players" with mutual friends!).
	// Taylor is friends with Jordan, Priya, and Alex (so Taylor's Friends tab shows 3 rich rows).
	// Sam Rivera sends a pending friend request to Maya.
	const friendPairs = [
		["maya", "jordan"],
		["maya", "priya"],
		["taylor", "jordan"],
		["taylor", "priya"],
		["taylor", "alex"],
		["alex", "jordan"],
		["alex", "priya"],
		["jordan", "priya"],
	];
	for (const [a, b] of friendPairs) {
		await apiJson("POST", "/api/friends/request", {
			token: users[a].token,
			body: { recipientId: users[b].id },
		});
		await apiJson("POST", "/api/friends/accept", {
			token: users[b].token,
			body: { requesterId: users[a].id },
		});
	}
	// One pending request TO the recording user (Maya) from Sam Rivera
	await apiJson("POST", "/api/friends/request", {
		token: users.sam.token,
		body: { recipientId: users.maya.id },
	});

	// 3. Mongoose direct operations ONLY where no public API exists:
	//    - Promote Jordan to admin so they can publish club announcements via API
	//    - Insert sample upcoming tournaments if the tournaments list is empty
	const mongoUri = fs.readFileSync(MONGO_URI_FILE, "utf8").trim();
	const mongoose = loadMongoose();
	await mongoose.connect(mongoUri);
	try {
		await mongoose.connection.db.collection("users").updateOne(
			{ _id: new mongoose.Types.ObjectId(users.jordan.id) },
			{ $set: { role: "admin" } }
		);

		// Re-login Jordan once to obtain a JWT with role: "admin"
		const jordanLogin = await apiJson("POST", "/api/auth/login", {
			body: { email: users.jordan.email, password: DEMO_PASSWORD },
		});
		if (jordanLogin.ok && jordanLogin.data?.accessToken) {
			users.jordan.token = jordanLogin.data.accessToken;
		}

		// Seed 3 friendly club announcements via real API (if none exist yet)
		const existingAnns = await apiJson("GET", "/api/announcements");
		if (!Array.isArray(existingAnns.data) || existingAnns.data.length === 0) {
			const announcements = [
				"Linn Gym Court B open drop-in runs Tuesday 4:30-6:30 PM and Thursday 7:00-9:00 PM this week.",
				"Fresh tubes of feather shuttles are available at the check-in desk for club practice.",
				"Spring regional tournament sign-ups are live in the Tournaments tab - pair up for doubles!",
			];
			for (const content of announcements) {
				await apiJson("POST", "/api/announcements", {
					token: users.jordan.token,
					body: { content },
				});
			}
		}

		// Seed sample upcoming tournaments if empty
		const existingTourns = await apiJson("GET", "/api/tournaments");
		const existingCount = Array.isArray(existingTourns.data)
			? existingTourns.data.length
			: Array.isArray(existingTourns.data?.tournaments)
				? existingTourns.data.tournaments.length
				: 0;

		if (existingCount === 0) {
			const dayMs = 24 * 60 * 60 * 1000;
			const futureDate = (daysFromNow) => new Date(Date.now() + daysFromNow * dayMs);
			const sampleTournaments = [
				{
					tournamentName: "Mason Spring Open (Sample)",
					hostUniversity: "George Mason University",
					eventLocation: "RAC Linn Gym, Fairfax, VA",
					startDate: futureDate(12),
					endDate: futureDate(13),
					registrationDeadline: futureDate(7),
					isOpenTournament: true,
					registrationUrl: "https://example.com/register/mason-spring-open",
					sourceUrl: "https://example.com/events/mason-spring-open",
					entryFee: "$25 / event",
					skillLevels: ["B Level", "C Level", "D Level"],
					divisions: [
						{ name: "Men's Singles", code: "MS", category: "Singles", maxDraw: 32, fee: "$25", feeAmount: 25 },
						{ name: "Women's Singles", code: "WS", category: "Singles", maxDraw: 32, fee: "$25", feeAmount: 25 },
						{ name: "Men's Doubles", code: "MD", category: "Doubles", maxDraw: 32, fee: "$25", feeAmount: 25 },
						{ name: "Mixed Doubles", code: "XD", category: "Doubles", maxDraw: 32, fee: "$25", feeAmount: 25 },
					],
					rsvpCount: 4,
					maxCapacity: 64,
					attendees: [
						new mongoose.Types.ObjectId(users.maya.id),
						new mongoose.Types.ObjectId(users.jordan.id),
						new mongoose.Types.ObjectId(users.priya.id),
						new mongoose.Types.ObjectId(users.taylor.id),
					],
					originalCaption: "Annual spring open at the RAC. Open to club players and local community competitors across Flights B, C, and D.",
					status: "active",
					linkStatus: "valid",
					createdAt: new Date(),
				},
				{
					tournamentName: "Northern Virginia Doubles Classic (Sample)",
					hostUniversity: "Fairfax Badminton Club",
					eventLocation: "Chantilly Sports Complex, VA",
					startDate: futureDate(21),
					endDate: futureDate(22),
					registrationDeadline: futureDate(15),
					isOpenTournament: true,
					registrationUrl: "https://example.com/register/nova-doubles-classic",
					sourceUrl: "https://example.com/events/nova-doubles-classic",
					entryFee: "$30 / pair",
					skillLevels: ["Intermediate", "Advanced"],
					divisions: [
						{ name: "Men's Doubles", code: "MD", category: "Doubles", maxDraw: 32, fee: "$30", feeAmount: 30 },
						{ name: "Women's Doubles", code: "WD", category: "Doubles", maxDraw: 32, fee: "$30", feeAmount: 30 },
						{ name: "Mixed Doubles", code: "XD", category: "Doubles", maxDraw: 32, fee: "$30", feeAmount: 30 },
					],
					rsvpCount: 3,
					maxCapacity: 64,
					attendees: [
						new mongoose.Types.ObjectId(users.alex.id),
						new mongoose.Types.ObjectId(users.jordan.id),
						new mongoose.Types.ObjectId(users.taylor.id),
					],
					originalCaption: "Dedicated doubles weekend featuring round-robin pools into main and consolation brackets.",
					status: "active",
					linkStatus: "valid",
					createdAt: new Date(),
				},
				{
					tournamentName: "DMV Collegiate & Open Cup (Sample)",
					hostUniversity: "Capital Metro Badminton",
					eventLocation: "College Park Field House, MD",
					startDate: futureDate(30),
					endDate: futureDate(31),
					registrationDeadline: futureDate(2), // Triggers "Closing Soon" badge
					isOpenTournament: true,
					registrationUrl: "https://example.com/register/dmv-open-cup",
					sourceUrl: "https://example.com/events/dmv-open-cup",
					entryFee: "$20 / event",
					skillLevels: ["Open", "Beginner", "Intermediate"],
					divisions: [
						{ name: "Men's Singles", code: "MS", category: "Singles", maxDraw: 32, fee: "$20", feeAmount: 20 },
						{ name: "Women's Doubles", code: "WD", category: "Doubles", maxDraw: 32, fee: "$20", feeAmount: 20 },
						{ name: "Mixed Doubles", code: "XD", category: "Doubles", maxDraw: 32, fee: "$20", feeAmount: 20 },
					],
					rsvpCount: 2,
					maxCapacity: 80,
					attendees: [
						new mongoose.Types.ObjectId(users.priya.id),
						new mongoose.Types.ObjectId(users.sam.id),
					],
					originalCaption: "Friendly regional cup welcoming local club teams, students, and weekend open players.",
					status: "active",
					linkStatus: "valid",
					createdAt: new Date(),
				},
				{
					tournamentName: "Potomac Shuttle Challenge (Sample)",
					hostUniversity: "Arlington Community Shuttle",
					eventLocation: "Ballston Rec Center, Arlington, VA",
					startDate: futureDate(44),
					endDate: futureDate(45),
					registrationDeadline: futureDate(37),
					isOpenTournament: true,
					registrationUrl: "https://example.com/register/potomac-challenge",
					sourceUrl: "https://example.com/events/potomac-challenge",
					entryFee: "$25 / event",
					skillLevels: ["Beginner", "Intermediate"],
					divisions: [
						{ name: "Men's Singles", code: "MS", category: "Singles", maxDraw: 32, fee: "$25", feeAmount: 25 },
						{ name: "Women's Singles", code: "WS", category: "Singles", maxDraw: 32, fee: "$25", feeAmount: 25 },
						{ name: "Mixed Doubles", code: "XD", category: "Doubles", maxDraw: 32, fee: "$25", feeAmount: 25 },
					],
					rsvpCount: 2,
					maxCapacity: 48,
					attendees: [
						new mongoose.Types.ObjectId(users.maya.id),
						new mongoose.Types.ObjectId(users.sam.id),
					],
					originalCaption: "One-day ladder and bracket tournament with feather shuttles provided for every court.",
					status: "active",
					linkStatus: "valid",
					createdAt: new Date(),
				},
				{
					tournamentName: "Loudoun Summer Smash (Sample)",
					hostUniversity: "Ashburn Badminton Association",
					eventLocation: "Ashburn Athletic Hall, VA",
					startDate: futureDate(58),
					endDate: futureDate(59),
					registrationDeadline: futureDate(50),
					isOpenTournament: true,
					registrationUrl: "https://example.com/register/loudoun-summer-smash",
					sourceUrl: "https://example.com/events/loudoun-summer-smash",
					entryFee: "$30 / event",
					skillLevels: ["Intermediate", "Advanced", "Open"],
					divisions: [
						{ name: "Men's Doubles", code: "MD", category: "Doubles", maxDraw: 32, fee: "$30", feeAmount: 30 },
						{ name: "Women's Doubles", code: "WD", category: "Doubles", maxDraw: 32, fee: "$30", feeAmount: 30 },
						{ name: "Mixed Doubles", code: "XD", category: "Doubles", maxDraw: 32, fee: "$30", feeAmount: 30 },
					],
					rsvpCount: 3,
					maxCapacity: 64,
					attendees: [
						new mongoose.Types.ObjectId(users.alex.id),
						new mongoose.Types.ObjectId(users.taylor.id),
						new mongoose.Types.ObjectId(users.maya.id),
					],
					originalCaption: "Six-court summer open with flighted draws for B, C, and D level players.",
					status: "active",
					linkStatus: "valid",
					createdAt: new Date(),
				},
				{
					tournamentName: "Fairfax Friday Night Ladder (Sample)",
					hostUniversity: "George Mason University",
					eventLocation: "RAC Linn Gym, Fairfax, VA",
					startDate: futureDate(68),
					endDate: futureDate(68),
					registrationDeadline: futureDate(62),
					isOpenTournament: true,
					registrationUrl: "https://example.com/register/fairfax-ladder",
					sourceUrl: "https://example.com/events/fairfax-ladder",
					entryFee: "$15",
					skillLevels: ["Beginner", "Intermediate"],
					divisions: [
						{ name: "Men's Doubles", code: "MD", category: "Doubles", maxDraw: 24, fee: "$15", feeAmount: 15 },
						{ name: "Mixed Doubles", code: "XD", category: "Doubles", maxDraw: 24, fee: "$15", feeAmount: 15 },
					],
					rsvpCount: 2,
					maxCapacity: 40,
					attendees: [
						new mongoose.Types.ObjectId(users.jordan.id),
						new mongoose.Types.ObjectId(users.priya.id),
					],
					originalCaption: "Casual rotating-partner doubles ladder under the lights at Linn Gym.",
					status: "active",
					linkStatus: "valid",
					createdAt: new Date(),
				},
			];
			await mongoose.connection.db.collection("tournaments").insertMany(sampleTournaments);
			log(`Inserted ${sampleTournaments.length} sample upcoming tournaments.`);
		}
	} finally {
		await mongoose.disconnect();
	}

	// 4. Community posts via API (7 posts across 6 authors -> max 2 per author, well under spam limit)
	const existingFeed = await apiJson("GET", "/api/forum", { token: users.maya.token });
	const existingPosts = Array.isArray(existingFeed.data) ? existingFeed.data : [];
	if (existingPosts.length < 5) {
		const postSpecs = [
			{
				author: "sam",
				title: "Beginner-friendly rally night this Thursday at Linn Gym",
				content:
					"Anyone else in D or C level want to warm up clears and net drops together at 7:00 PM Thursday? Happy to rotate partners so everyone gets plenty of games!",
				category: "meetup_rally",
				tags: ["DropIn", "LinnGym"],
				reactions: [
					["priya", "👍"],
					["maya", "❤️"],
				],
				comments: [
					["priya", "Count me in! I will bring an extra tube of nylon shuttles for warm-ups."],
				],
			},
			{
				author: "alex",
				title: "First impressions: Nanoflare 700 strung with BG80 at 25 lbs",
				content:
					"Switched from BG65 to BG80 at 25 lbs last night and the crispness on flat drives is night and day. Great control at the net without feeling too stiff on defense.",
				category: "gear_review",
				tags: ["Rackets", "Strings"],
				reactions: [
					["jordan", "🔥"],
					["taylor", "👍"],
					["maya", "👍"],
				],
				comments: [
					["taylor", "BG80 at 25 lbs is my go-to too — awesome repulsion for doubles."],
					["maya", "Might try that on my spare Astrox before the Spring Open!"],
				],
			},
			{
				author: "taylor",
				title: "Spring Open sign-ups — looking for a Mixed Doubles partner",
				content:
					"Planning to enter B/C Mixed Doubles for the Mason Spring Open next month. I usually play back court with steady smashes and drops. Message me if you want to test a few games at the RAC!",
				category: "general",
				tags: ["SpringOpen", "MixedDoubles"],
				reactions: [
					["jordan", "👍"],
					["alex", "🔥"],
				],
				comments: [
					["jordan", "Hope we get a big GMU turnout this semester!"],
				],
			},
			{
				author: "priya",
				title: "Quick 10-minute footwork drill before drop-in",
				content:
					"Started doing 6-corner shadow footwork with a split-step timer before Tuesday drop-in and my recovery to the center feels way quicker. Anyone want to run a quick warm-up before 4:30 PM?",
				category: "training",
				tags: ["Footwork", "Training"],
				reactions: [
					["sam", "❤️"],
					["maya", "👍"],
				],
				comments: [
					["sam", "Yes please! I definitely need help timing my split-step."],
				],
			},
			{
				author: "maya",
				title: "Extra tube of feather shuttles for tonight's games",
				content:
					"Grabbed two fresh tubes of Aerosensa 30s on my way to campus. If anyone wants to split a tube for doubles games on Court B tonight, find me by the bleachers around 5 PM!",
				category: "general",
				tags: ["Shuttles", "RAC"],
				reactions: [
					["jordan", "❤️"],
					["priya", "👍"],
					["alex", "🔥"],
				],
				comments: [
					["alex", "Lifesaver — I will split half a tube with you!"],
				],
			},
			{
				author: "jordan",
				title: "Friday Drop-In Doubles at RAC Linn Gym — need 2 more!",
				content:
					"Setting up a lively C/B level doubles rotation on Linn Gym Court B this Friday evening. All friendly rallies, rotating partners every game so everyone stays fresh.",
				category: "find_partner",
				tags: ["Doubles", "FridayDropIn", "RAC"],
				playerMatchmaking: {
					isEnabled: true,
					format: "Doubles",
					skillLevelRequired: "C / B Level",
					preferredCourt: "RAC Linn Gym Court B",
					timeWindow: "Fri 5:30 - 7:30 PM",
					slotsNeeded: 3,
				},
				rsvps: ["maya", "alex"],
				reactions: [
					["maya", "🔥"],
					["priya", "👍"],
					["alex", "👍"],
					["taylor", "❤️"],
				],
				comments: [
					["maya", "Just RSVP'd — bringing extra grips and shuttles!"],
					["priya", "See you all on Court B!"],
				],
			},
		];

		for (const spec of postSpecs) {
			const res = await apiJson("POST", "/api/forum", {
				token: users[spec.author].token,
				body: {
					title: spec.title,
					content: spec.content,
					category: spec.category,
					tags: spec.tags,
					visibility: "PUBLIC",
					...(spec.playerMatchmaking ? { playerMatchmaking: spec.playerMatchmaking } : {}),
				},
			});
			if (!res.ok || !res.data?._id) {
				throw new Error(`Failed creating post "${spec.title}": ${res.status} ${JSON.stringify(res.data)}`);
			}
			const postId = String(res.data._id);

			if (spec.rsvps) {
				for (const who of spec.rsvps) {
					await apiJson("POST", `/api/forum/${postId}/rsvp`, {
						token: users[who].token,
						body: {},
					});
				}
			}
			if (spec.reactions) {
				for (const [who, emoji] of spec.reactions) {
					await apiJson("POST", `/api/forum/${postId}/react`, {
						token: users[who].token,
						body: { emoji },
					});
				}
			}
			if (spec.comments) {
				for (const [who, text] of spec.comments) {
					await apiJson("POST", `/api/forum/${postId}/comments`, {
						token: users[who].token,
						body: { content: text },
					});
				}
			}
			await sleep(120); // Slight timestamp spacing so feed ordering is deterministic
		}
		log(`Seeded ${postSpecs.length} community posts with reactions, comments, and RSVPs.`);
	}

	// 5. Seed 2 short chat threads for Maya (with Jordan & Priya) via API
	const existingChats = await apiJson("GET", `/api/messages/recent/${users.maya.id}`, {
		token: users.maya.token,
	});
	if (!Array.isArray(existingChats.data) || existingChats.data.length === 0) {
		// Conversation with Priya Patel
		await apiJson("POST", "/api/messages", {
			token: users.priya.token,
			body: {
				receiverId: users.maya.id,
				content: "Hey Maya! Are you joining Tuesday 4:30 drop-in at Linn Gym?",
			},
		});
		await sleep(150);
		await apiJson("POST", "/api/messages", {
			token: users.maya.token,
			body: {
				receiverId: users.priya.id,
				content: "Yes! Let's warm up net shots before doubles starts.",
			},
		});
		await sleep(150);

		// Conversation with Jordan Lee (most recent -> appears first in Chats dropdown, unread dot!)
		await apiJson("POST", "/api/messages", {
			token: users.maya.token,
			body: {
				receiverId: users.jordan.id,
				content: "Hey Jordan, are courts open for Friday evening doubles?",
			},
		});
		await sleep(150);
		await apiJson("POST", "/api/messages", {
			token: users.jordan.token,
			body: {
				receiverId: users.maya.id,
				content: "Yep! Linn Gym Court B is open at 5 PM — Alex is in too.",
			},
		});
		await sleep(150);
		await apiJson("POST", "/api/messages", {
			token: users.jordan.token,
			body: {
				receiverId: users.maya.id,
				content: "Want to lock in a warm-up court before everyone arrives?",
			},
		});
		log("Seeded 2 chat threads (Jordan Lee & Priya Patel).");
	}

	return users;
}

// ---------------------------------------------------------------------------
// Playwright cursor, routing, and video helpers
// ---------------------------------------------------------------------------

function isAllowedLocalUrl(url) {
	try {
		const u = new URL(url);
		if (u.protocol === "data:" || u.protocol === "blob:") return true;
		if (!["localhost", "127.0.0.1"].includes(u.hostname)) return false;
		// Abort calls to the absent optional Java court microservice (:8081) immediately
		// so Dashboard renders its weekly RAC schedule fallback without TCP timeout lag.
		if (u.port === "8081") return false;
		return true;
	} catch {
		return true;
	}
}

const CURSOR_INIT_SCRIPT = () => {
	// Keep mouse cursor visibly rendered inside headless video captures
	const installCursor = () => {
		if (document.getElementById("__showcase_cursor")) return;
		const dot = document.createElement("div");
		dot.id = "__showcase_cursor";
		Object.assign(dot.style, {
			position: "fixed",
			left: "-40px",
			top: "-40px",
			width: "18px",
			height: "18px",
			marginLeft: "-9px",
			marginTop: "-9px",
			borderRadius: "50%",
			background: "rgba(0, 102, 51, 0.28)",
			border: "2px solid rgba(15, 23, 42, 0.85)",
			boxShadow: "0 2px 6px rgba(0,0,0,0.22)",
			pointerEvents: "none",
			zIndex: "2147483647",
			transition: "transform 110ms ease-out, background 110ms ease-out",
		});
		(document.body || document.documentElement).appendChild(dot);

		window.addEventListener(
			"mousemove",
			(e) => {
				dot.style.left = `${e.clientX}px`;
				dot.style.top = `${e.clientY}px`;
			},
			{ passive: true, capture: true }
		);
		window.addEventListener(
			"mousedown",
			() => {
				dot.style.transform = "scale(0.72)";
				dot.style.background = "rgba(0, 102, 51, 0.55)";
			},
			{ passive: true, capture: true }
		);
		window.addEventListener(
			"mouseup",
			() => {
				dot.style.transform = "scale(1)";
				dot.style.background = "rgba(0, 102, 51, 0.28)";
			},
			{ passive: true, capture: true }
		);
	};

	if (document.readyState === "loading") {
		document.addEventListener("DOMContentLoaded", installCursor, { once: true });
	} else {
		installCursor();
	}
};

function createSessionInitScript(recordingUser) {
	return (sessionData) => {
		// Force light mode & suppress onboarding/push/PWA prompts before React mounts
		if (window.location.origin === sessionData.origin) {
			localStorage.setItem("accessToken", sessionData.accessToken);
			localStorage.setItem("refreshToken", sessionData.refreshToken);
			localStorage.setItem("user", JSON.stringify(sessionData.user));
			localStorage.setItem("themeMode", "light");
			localStorage.setItem("onboardingComplete", "true");
			localStorage.setItem("hidePushPrompt", "true");
			localStorage.setItem("pwa_install_dismissed", "true");
		}
	};
}

async function attachLocalOnlyRouting(page) {
	await page.route("**/*", (route) => {
		const url = route.request().url();
		if (isAllowedLocalUrl(url)) return route.continue();
		return route.abort();
	});
}

async function moveCursorTo(page, target, { steps = 20 } = {}) {
	if (typeof target?.boundingBox === "function") {
		await target.scrollIntoViewIfNeeded().catch(() => {});
		const box = await target.boundingBox();
		if (!box) throw new Error("Target locator has no visible bounding box");
		const x = box.x + box.width / 2;
		const y = box.y + box.height / 2;
		await page.mouse.move(x, y, { steps });
		return { x, y };
	}
	await page.mouse.move(target.x, target.y, { steps });
	return target;
}

async function smoothClick(page, locator, { steps = 20, prePause = 220, postPause = 350 } = {}) {
	await moveCursorTo(page, locator, { steps });
	await sleep(prePause);
	await page.mouse.down();
	await sleep(70);
	await page.mouse.up();
	await sleep(postPause);
}

async function smoothScroll(page, totalDeltaY, { chunks = 16, intervalMs = 60 } = {}) {
	const stepY = totalDeltaY / chunks;
	for (let i = 0; i < chunks; i++) {
		await page.mouse.wheel(0, stepY);
		await sleep(intervalMs);
	}
}

function savePlaywrightVideo(rawPath, outPath) {
	fs.mkdirSync(path.dirname(outPath), { recursive: true });
	try {
		fs.renameSync(rawPath, outPath);
	} catch {
		// Cross-device fallback (e.g., os.tmpdir() on a different drive)
		fs.copyFileSync(rawPath, outPath);
		fs.rmSync(rawPath, { force: true });
	}
}

async function createConfiguredContext(browser, recordingUser, { record = false } = {}) {
	const opts = {
		viewport: { width: 1280, height: 800 },
		deviceScaleFactor: 1,
		colorScheme: "light",
	};
	if (record) {
		fs.mkdirSync(TMP_VIDEO_DIR, { recursive: true });
		opts.recordVideo = { dir: TMP_VIDEO_DIR, size: { width: 1280, height: 800 } };
	}
	const ctx = await browser.newContext(opts);
	await ctx.addInitScript(createSessionInitScript(recordingUser), {
		origin: WEB_URL,
		accessToken: recordingUser.token,
		refreshToken: recordingUser.refreshToken,
		user: recordingUser.user,
	});
	if (record) {
		await ctx.addInitScript(CURSOR_INIT_SCRIPT);
	}
	return ctx;
}

async function waitForAppReady(page) {
	// Ensure ServerWarmup ("Waking up the server") is gone and main content is rendered
	await page.waitForFunction(
		() => !document.body.innerText.includes("Waking up the server"),
		{ timeout: 20000 }
	);
}

// ---------------------------------------------------------------------------
// Pre-warm Vite & capture hero screenshot
// ---------------------------------------------------------------------------

async function warmupAndCaptureHero(browser, users) {
	log("Pre-warming Vite routes and capturing Community hero image...");
	const ctx = await createConfiguredContext(browser, users.maya, { record: false });
	const page = await ctx.newPage();
	await attachLocalOnlyRouting(page);

	// Visit all target routes once so Vite compiles/caches lazy bundles before recording
	await page.goto(`${WEB_URL}/`, { waitUntil: "domcontentloaded" });
	await waitForAppReady(page);
	await page.getByText("Badminton hours this week").waitFor({ state: "visible", timeout: 15000 });

	await page.goto(`${WEB_URL}/matchmaking`, { waitUntil: "domcontentloaded" });
	await waitForAppReady(page);
	await page.getByText("Taylor Nguyen").first().waitFor({ state: "visible", timeout: 15000 });

	await page.goto(`${WEB_URL}/profile/${users.taylor.id}`, { waitUntil: "domcontentloaded" });
	await waitForAppReady(page);
	await page.getByRole("tab", { name: /friends/i }).waitFor({ state: "visible", timeout: 15000 });

	await page.goto(`${WEB_URL}/tournaments`, { waitUntil: "domcontentloaded" });
	await waitForAppReady(page);
	await page.getByText("Mason Spring Open (Sample)").first().waitFor({ state: "visible", timeout: 15000 });

	// Land on Community feed for the hero screenshot
	await page.goto(`${WEB_URL}/community`, { waitUntil: "domcontentloaded" });
	await waitForAppReady(page);
	await page.getByTestId("facebook-composer-card").waitFor({ state: "visible", timeout: 15000 });
	await page.locator('[data-testid^="post-card"]').first().waitFor({ state: "visible", timeout: 15000 });
	await sleep(700);

	fs.mkdirSync(SHOWCASE_DIR, { recursive: true });
	const heroPath = path.join(SHOWCASE_DIR, "hero.jpg");
	await page.screenshot({ path: heroPath, type: "jpeg", quality: 80 });
	log(`Captured hero screenshot: ${path.relative(REPO, heroPath)}`);

	await ctx.close();
}

// ---------------------------------------------------------------------------
// Clip recording helper
// ---------------------------------------------------------------------------

async function recordClip(browser, recordingUser, slug, fn) {
	log(`Recording clip: ${slug}...`);
	const ctx = await createConfiguredContext(browser, recordingUser, { record: true });
	const page = await ctx.newPage();
	await attachLocalOnlyRouting(page);

	const posterPath = path.join(CLIPS_DIR, `${slug}-poster.jpg`);
	fs.mkdirSync(CLIPS_DIR, { recursive: true });

	const takePoster = async () => {
		// Briefly hide the synthetic cursor dot so static posters never have a dot over text
		await page.evaluate(() => {
			const el = document.getElementById("__showcase_cursor");
			if (el) el.style.visibility = "hidden";
		}).catch(() => {});
		await page.screenshot({ path: posterPath, type: "jpeg", quality: 80 });
		await page.evaluate(() => {
			const el = document.getElementById("__showcase_cursor");
			if (el) el.style.visibility = "visible";
		}).catch(() => {});
	};

	await fn(page, { takePoster });

	const rawVideoPath = await page.video().path();
	await ctx.close();

	const outWebm = path.join(CLIPS_DIR, `${slug}.webm`);
	savePlaywrightVideo(rawVideoPath, outWebm);
	log(`Saved ${slug}.webm + ${slug}-poster.jpg`);
}

// ---------------------------------------------------------------------------
// Individual clip choreographies (each ~6-10s of smooth, purposeful motion)
// ---------------------------------------------------------------------------

async function recordRacCourts(browser, users) {
	await recordClip(browser, users.maya, "rac-courts", async (page, { takePoster }) => {
		await page.goto(`${WEB_URL}/`, { waitUntil: "domcontentloaded" });
		await waitForAppReady(page);
		await page.getByText("Badminton hours this week").waitFor({ state: "visible", timeout: 15000 });
		await page.getByText("Club updates").waitFor({ state: "visible", timeout: 15000 });
		await sleep(400);

		await takePoster();
		await page.mouse.move(420, 210, { steps: 1 });
		await sleep(600);

		// Glide across the Court Status heading & Estimated Court Availability bar
		await moveCursorTo(page, page.getByText("RAC Linn Gym Court B").first(), { steps: 20 });
		await sleep(500);
		await moveCursorTo(page, page.getByText("Estimated Court Availability").first(), { steps: 18 });
		await sleep(450);

		// Sweep smoothly across the weekly badminton schedule cards
		const slotCards = page.locator("section").filter({ hasText: "Court status" }).locator("h3 + div > div");
		const slotCount = await slotCards.count();
		for (let i = 0; i < Math.min(slotCount, 4); i++) {
			await moveCursorTo(page, slotCards.nth(i), { steps: 16 });
			await sleep(550);
		}

		// Glance over to Club updates on the right
		await moveCursorTo(page, page.getByText("Club updates").first(), { steps: 20 });
		await sleep(900);
	});
}

async function recordPartnersFriends(browser, users) {
	await recordClip(browser, users.maya, "partners-friends", async (page, { takePoster }) => {
		await page.goto(`${WEB_URL}/matchmaking`, { waitUntil: "domcontentloaded" });
		await waitForAppReady(page);
		const taylorLink = page.getByRole("link", { name: "Taylor Nguyen" }).first();
		await taylorLink.waitFor({ state: "visible", timeout: 15000 });
		await sleep(450);

		// Capture poster on the Players directory showing member cards & skill levels
		await takePoster();
		await page.mouse.move(360, 240, { steps: 1 });
		await sleep(750);

		// Move smoothly over to Taylor Nguyen's card and open their profile
		await smoothClick(page, taylorLink, { steps: 22, prePause: 250, postPause: 350 });
		const addBtn = page.getByRole("button", { name: /Add friend for Taylor Nguyen/i }).first();
		await addBtn.waitFor({ state: "visible", timeout: 15000 });
		await sleep(650);

		// Click "Add friend" -> transitions cleanly to "Request Sent"
		await smoothClick(page, addBtn, { steps: 20, prePause: 220, postPause: 280 });
		await page.getByRole("button", { name: /cancel friend request to Taylor Nguyen/i }).first().waitFor({ state: "visible", timeout: 8000 });
		await sleep(650);

		// Switch to the Friends tab to show Taylor's Friends tab rows
		const friendsTab = page.getByRole("tab", { name: /^friends$/i }).first();
		await smoothClick(page, friendsTab, { steps: 18, prePause: 180, postPause: 300 });
		await page.getByText("Jordan Lee").first().waitFor({ state: "visible", timeout: 10000 });
		await sleep(350);

		// Gently scroll down slightly and hover a friend row so rows are clearly framed
		await smoothScroll(page, 180, { chunks: 10, intervalMs: 40 });
		await moveCursorTo(page, page.getByText("Jordan Lee").first(), { steps: 16 });
		await sleep(1000);
	});
}

async function recordMessengerChat(browser, users) {
	await recordClip(browser, users.maya, "messenger-chat", async (page, { takePoster }) => {
		await page.goto(`${WEB_URL}/community`, { waitUntil: "domcontentloaded" });
		await waitForAppReady(page);
		await page.getByTestId("facebook-composer-card").waitFor({ state: "visible", timeout: 15000 });
		await page.locator('[data-testid^="post-card"]').first().waitFor({ state: "visible", timeout: 15000 });
		const msgIcon = page.getByRole("button", { name: /View messages/i }).first();
		await msgIcon.waitFor({ state: "visible", timeout: 10000 });
		await sleep(350);

		await page.mouse.move(740, 220, { steps: 1 });
		await sleep(400);

		// 1. Click top-bar message icon -> opens Chats dropdown
		await smoothClick(page, msgIcon, { steps: 18, prePause: 160, postPause: 300 });
		const jordanRow = page.getByRole("button", { name: /Chat with Jordan Lee/i }).first();
		await jordanRow.waitFor({ state: "visible", timeout: 10000 });
		await sleep(550);

		// 2. Click Jordan Lee -> opens docked chat window right over Community
		await smoothClick(page, jordanRow, { steps: 16, prePause: 150, postPause: 250 });
		const inputBox = page.getByPlaceholder("Aa").first();
		await inputBox.waitFor({ state: "visible", timeout: 10000 });
		await sleep(450);

		// 3. Type and send a natural reply
		await smoothClick(page, inputBox, { steps: 16, prePause: 120, postPause: 120 });
		const replyText = "Sounds great, see you on Court B at 5!";
		await inputBox.pressSequentially(replyText, { delay: 20 });
		await sleep(150);
		await inputBox.press("Enter");
		await page.getByText(replyText).first().waitFor({ state: "visible", timeout: 8000 });
		await sleep(550);

		// Capture poster while the open chat window & new message sit over Community
		await takePoster();

		// 4. Minimize chat window -> collapses to floating profile bubble
		const minBtn = page.getByRole("button", { name: "Minimize chat window" }).first();
		await smoothClick(page, minBtn, { steps: 16, prePause: 180, postPause: 280 });
		const bubble = page.getByRole("button", { name: /^Chat with Jordan Lee$/i }).last();
		await bubble.waitFor({ state: "visible", timeout: 8000 });
		await moveCursorTo(page, bubble, { steps: 14 });
		await sleep(900);
	});
}

async function recordTournaments(browser, users) {
	await recordClip(browser, users.maya, "tournaments", async (page, { takePoster }) => {
		await page.goto(`${WEB_URL}/tournaments`, { waitUntil: "domcontentloaded" });
		await waitForAppReady(page);
		const firstCardTitle = page.getByText("Mason Spring Open (Sample)").first();
		await firstCardTitle.waitFor({ state: "visible", timeout: 15000 });
		await sleep(400);

		// Capture poster of the upcoming tournaments grid
		await takePoster();
		await page.mouse.move(460, 220, { steps: 1 });
		await sleep(700);

		// Hover across the top row of upcoming tournaments
		await moveCursorTo(page, firstCardTitle, { steps: 18 });
		await sleep(550);
		const secondCardTitle = page.getByText("Northern Virginia Doubles Classic (Sample)").first();
		if (await secondCardTitle.isVisible().catch(() => false)) {
			await moveCursorTo(page, secondCardTitle, { steps: 18 });
			await sleep(550);
		}

		// Smoothly scroll down through the upcoming events list
		await smoothScroll(page, 460, { chunks: 18, intervalMs: 50 });
		await sleep(600);

		const lowerCard = page.getByText("Loudoun Summer Smash (Sample)").first();
		if (await lowerCard.isVisible().catch(() => false)) {
			await moveCursorTo(page, lowerCard, { steps: 18 });
			await sleep(650);
		}

		// Gently scroll back toward the top for a smooth loop transition
		await smoothScroll(page, -460, { chunks: 16, intervalMs: 45 });
		await sleep(750);
	});
}

// ---------------------------------------------------------------------------
// Main entry point
// ---------------------------------------------------------------------------

async function main() {
	let browser = null;
	try {
		await ensureLocalStack();
		const users = await seedAllData();

		browser = await chromium.launch({ headless: !HEADED });

		await warmupAndCaptureHero(browser, users);
		await recordRacCourts(browser, users);
		await recordPartnersFriends(browser, users);
		await recordMessengerChat(browser, users);
		await recordTournaments(browser, users);

		await browser.close();
		browser = null;

		// Report all 9 generated files and verify non-empty + under 2.5 MB
		const expectedFiles = [
			path.join(SHOWCASE_DIR, "hero.jpg"),
			path.join(CLIPS_DIR, "rac-courts.webm"),
			path.join(CLIPS_DIR, "rac-courts-poster.jpg"),
			path.join(CLIPS_DIR, "partners-friends.webm"),
			path.join(CLIPS_DIR, "partners-friends-poster.jpg"),
			path.join(CLIPS_DIR, "messenger-chat.webm"),
			path.join(CLIPS_DIR, "messenger-chat-poster.jpg"),
			path.join(CLIPS_DIR, "tournaments.webm"),
			path.join(CLIPS_DIR, "tournaments-poster.jpg"),
		];

		console.log("\n=== Showcase Media Outputs ===");
		let anyOversized = false;
		let anyMissing = false;
		for (const filePath of expectedFiles) {
			const rel = path.relative(REPO, filePath).replace(/\\/g, "/");
			if (!fs.existsSync(filePath)) {
				console.log(`  MISSING  ${rel}`);
				anyMissing = true;
				continue;
			}
			const bytes = fs.statSync(filePath).size;
			const kb = (bytes / 1024).toFixed(1);
			const mb = (bytes / (1024 * 1024)).toFixed(2);
			const isClip = filePath.endsWith(".webm");
			const sizeFlag = isClip && bytes > MAX_CLIP_BYTES ? "  [OVER 2.5 MB!]" : "";
			if (isClip && bytes > MAX_CLIP_BYTES) anyOversized = true;
			if (bytes === 0) anyMissing = true;
			console.log(`  OK       ${rel.padEnd(50)} ${kb.padStart(8)} KB (${mb} MB)${sizeFlag}`);
		}
		console.log("==============================\n");

		if (anyMissing) {
			throw new Error("One or more expected showcase media files are missing or empty.");
		}
		if (anyOversized) {
			console.warn("[showcase] WARNING: At least one .webm clip exceeded 2.5 MB.");
		}
	} finally {
		if (browser) await browser.close().catch(() => {});
		await stopLocalStack();
		fs.rmSync(TMP_VIDEO_DIR, { recursive: true, force: true });
	}
}

process.on("SIGINT", async () => {
	await stopLocalStack();
	process.exit(130);
});

main().catch((err) => {
	console.error("[showcase] FAILED:", err);
	process.exit(1);
});
