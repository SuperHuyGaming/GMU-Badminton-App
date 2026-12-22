require("dotenv").config();
const express = require("express");
const cors = require("cors");
const mongoose = require("mongoose");
const http = require("http");
const v8 = require("v8");
const { Server } = require("socket.io");
const { getRacStatus, getWeeklySchedule } = require("./services/scraper");
const { trackOpenGroups } = require("./services/openGroups");

const { initializeGemini } = require("./utils/aiCoach");

function inspectStartupMemory() {
	const heapStats = v8.getHeapStatistics();
	const heapLimitMB = Math.round(heapStats.heap_size_limit / (1024 * 1024));
	const memUsage = process.memoryUsage();
	const rssMB = Math.round(memUsage.rss / (1024 * 1024));
	const heapUsedMB = Math.round(memUsage.heapUsed / (1024 * 1024));
	const heapTotalMB = Math.round(memUsage.heapTotal / (1024 * 1024));
	const isRender = Boolean(process.env.RENDER || process.env.RENDER_SERVICE_ID);
	const nodeOptions = process.env.NODE_OPTIONS || "";

	console.log("==================================================");
	console.log("📊 [Memory Monitor] Startup Memory Configuration:");
	console.log(`   - V8 Heap Size Limit: ${heapLimitMB} MB`);
	console.log(`   - Initial Heap Total:  ${heapTotalMB} MB (Used: ${heapUsedMB} MB)`);
	console.log(`   - Initial Process RSS: ${rssMB} MB`);
	console.log(`   - NODE_OPTIONS:        ${nodeOptions || "None"}`);
	console.log(`   - Environment:         ${isRender ? "Render Cloud" : (process.env.NODE_ENV || "development")}`);

	if (heapLimitMB <= 512 || isRender) {
		console.log("⚠️ [Memory Monitor] Low-heap environment detected (<=512MB RAM tier).");
		console.log("   - Autonomous scraper heap guards active (200MB ceiling).");
		console.log("   - Cheerio DOM parsing caps & microtask GC yielding enabled.");
		if (heapLimitMB > 450) {
			console.warn("⚠️ [Memory Monitor] Warning: Heap limit > 450MB on 512MB RAM host risks container cgroup OOM kill.");
			console.warn("   Recommendation: Configure NODE_OPTIONS='--max-old-space-size=300' for safe headroom.");
		}
	}
	console.log("==================================================");

	return { heapLimitMB, heapUsedMB, rssMB, isRender };
}

if (process.env.NODE_ENV !== "test") {
	inspectStartupMemory();
	mongoose
		.connect(process.env.MONGO_URI)
		.then(async () => {
			console.log("Successfully connected to MongoDB!");
			initializeGemini();
			require("./utils/seedFeed")();
			// Tournaments must be explicitly reviewed and approved by human admins before going live.
		})
		.catch((error) => console.error("MongoDB connection failed:", error));
}

const helmet = require("helmet");
const mongoSanitize = require("express-mongo-sanitize");
const rateLimit = require("express-rate-limit");

const app = express();
app.set('trust proxy', 1); // Trust the first proxy (Render's load balancer) for correct rate limiting IP detection

// CORS Configuration - MUST precede metrics & rate-limiting middleware
const staticAllowedOrigins = [
	"http://localhost:5173", 
	"http://localhost:3000",
	"http://localhost:4173",
	"http://127.0.0.1:5173",
	"http://127.0.0.1:3000",
	"http://127.0.0.1:4173",
	"https://gmu-frontend-staging.onrender.com",
	"https://gmu-badminton-app.onrender.com",
	"https://gmu-badminton-openplayschedule.onrender.com",
	"https://gmu-badminton.onrender.com",
	// The addresses people use: production and staging on the custom domain.
	"https://gmubadmintonschedule.bentruong.dev",
	"https://staging.gmubadmintonschedule.bentruong.dev"
];

const envOrigins = (process.env.FRONTEND_URL || "")
	.split(",")
	.map((s) => s.trim().replace(/\/+$/, ""))
	.filter(Boolean);

const additionalOrigins = (process.env.ADDITIONAL_ALLOWED_ORIGINS || "")
	.split(",")
	.map((s) => s.trim().replace(/\/+$/, ""))
	.filter(Boolean);

const allowedOrigins = [...new Set([...staticAllowedOrigins, ...envOrigins, ...additionalOrigins])];

const isOriginAllowed = (origin) => {
	if (!origin) return true;
	const norm = origin.toLowerCase().trim().replace(/\/+$/, "");
	// 1. Static and environment whitelisted origins
	if (allowedOrigins.some((o) => o && o.toLowerCase().trim().replace(/\/+$/, "") === norm)) return true;
	// 2. Localhost & loopback development environments
	if (/^https?:\/\/(localhost|127\.0\.0\.1)(:[0-9]+)?$/.test(norm)) return true;
	// 3. Official George Mason University academic domains (*.gmu.edu)
	if (/^https?:\/\/([a-z0-9-]+\.)*gmu\.edu$/.test(norm)) return true;
	// 4. Staging and preview deployments on Render strictly prefixed with GMU identifiers
	if (/^https:\/\/([a-z0-9-]+\.)*(?:[a-z0-9-]+-)?gmu-[a-z0-9-]+\.onrender\.com$/.test(norm)) return true;
	return false;
};

const corsOptions = {
	origin: function (origin, callback) {
		if (isOriginAllowed(origin)) {
			callback(null, true);
		} else {
			callback(null, false);
		}
	},
	credentials: true,
	methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
	allowedHeaders: ["Content-Type", "Authorization", "X-Requested-With", "Accept", "x-scraper-secret", "Idempotency-Key", "idempotency-key"],
	exposedHeaders: ["Content-Range", "X-Content-Range"],
	maxAge: 86400,
	optionsSuccessStatus: 204
};

app.use(cors(corsOptions));
app.options("*", cors(corsOptions));

// 1. HTTP Security Headers
app.use(helmet());

const { redisClient, redisEnabled } = require("./config/redis");
const RedisStore = require("rate-limit-redis").default;

// 3. Global API Rate Limiting (Backed by Redis if available)
const apiLimiter = rateLimit({
	windowMs: 15 * 60 * 1000, // 15 minutes
	max: Number(process.env.RATE_LIMIT_MAX) || 5000, // Limit each IP to 5000 requests per `window`
	standardHeaders: true,
	legacyHeaders: false,
	skip: (req) => req.method === "OPTIONS", // Never rate limit CORS preflight requests
    ...(redisEnabled && {
        store: new RedisStore({
            sendCommand: (...args) => redisClient.call(...args),
        }),
    }),
	message: "Too many requests from this IP, please try again after 15 minutes."
});
app.use("/api/", apiLimiter);

// FIX 1: Sidestep the stuck port by using 5005 locally!
const PORT = process.env.PORT || 5005;
const server = http.createServer(app);

const io = new Server(server, {
	cors: {
		origin: corsOptions.origin,
		methods: ["GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS"],
		credentials: true
	},
	transports: ["websocket", "polling"],
	pingInterval: 10000,
	pingTimeout: 5000,
	connectTimeout: 20000,
	allowUpgrades: true,
	cookie: false
});

// Setup Socket.io Redis Adapter for multi-instance scaling
const { createAdapter } = require("@socket.io/redis-adapter");
const { createClient } = require("redis");

const REDIS_URL = process.env.REDIS_URL;
if (REDIS_URL) {
	const pubClient = createClient({ url: REDIS_URL });
	const subClient = pubClient.duplicate();

	Promise.all([pubClient.connect(), subClient.connect()]).then(() => {
		io.adapter(createAdapter(pubClient, subClient));
		console.log("🚀 Socket.io Redis Adapter connected for horizontal scaling");
	}).catch((err) => {
		console.error("❌ Redis Adapter Error:", err);
	});
} else {
	console.log("ℹ️ No REDIS_URL found. Using local in-memory Socket.io adapter.");
}

app.use((req, res, next) => {
	req.io = io;
	next();
});

const { accountGuard, isTokenCurrent } = require("./middleware/accountGuard");
app.use("/api", accountGuard);

app.use(express.json({ limit: "1mb" })); // Reduced to 1mb for security
app.use(express.urlencoded({ limit: "1mb", extended: true }));

// Removes database operators ($ne and the like) from what people send. It must come after the two
// parsers above: before them there is no body to clean.
app.use(mongoSanitize());

const authRoutes = require("./routes/auth");
app.use("/api/auth", authRoutes);
// Tester sign-in: staging and local only. A bad setting stops the server rather than going live.
const { assertSafeTestLoginConfig, testLoginAllowed } = require("./config/testLogin");
assertSafeTestLoginConfig(process.env);
if (testLoginAllowed(process.env)) {
	app.use("/api/auth", require("./routes/testLogin"));
	console.warn("[test-login] Tester sign-in is ON (APP_ENV=" + process.env.APP_ENV + ").");
}
const forumRoutes = require("./routes/forum");
app.use("/api/forum", forumRoutes);
const { router: profileRoutes } = require("./routes/profile");
app.use("/api/profile", profileRoutes);
const adminTournamentsRoutes = require("./routes/adminTournaments");
app.use("/api/admin/tournaments", adminTournamentsRoutes);
const tournamentRoutes = require("./routes/tournaments");
app.use("/api/tournaments", tournamentRoutes);
const courtRoutes = require("./routes/courts");
app.use("/api/courts", courtRoutes);
const adminRoutes = require("./routes/admin");
app.use("/api/admin", adminRoutes);
const announcementRoutes = require("./routes/announcements");
app.use("/api/announcements", announcementRoutes);
app.use("/api/upload", require("./routes/upload"));
app.use("/api/friends", require("./routes/friends"));
app.use("/api/messages", require("./routes/messages"));
app.use("/api/groups", require("./routes/groups"));
app.use("/api/matches", require("./routes/matches"));
app.use("/api/push", require("./routes/push"));
app.use("/api/coach", require("./routes/coach"));
app.use("/api/matchmaking", require("./routes/matchmaking"));
app.use("/api/marketplace", require("./routes/marketplace"));
app.use("/api/feed", require("./routes/feed"));
app.use("/api/calendar", require("./routes/calendar"));
app.use("/api/scrape", require("./routes/scrape"));
app.use("/api/search", require("./routes/search"));
app.use("/api/feedback", require("./routes/feedback"));
app.use("/api/visits", require("./routes/visits"));
app.use("/api/today", require("./routes/today"));
app.use("/api/invites", require("./routes/invites"));
app.use("/api/error-reports", require("./routes/errorReports"));

// Make io accessible globally
app.set("io", io);

// Multi-tab tracking: Map<userId, Set<socketId>>
const onlineUsers = new Map();
app.set("onlineUsers", onlineUsers);

const jwt = require("jsonwebtoken");
const { JWT_SECRET: SOCKET_JWT_SECRET } = require("./config/jwtSecret");

io.on("connection", (socket) => {
	console.log("New socket connection:", socket.id);
	trackOpenGroups(socket);
	
	socket.on("joinUserRoom", async (payload) => {
		// The personal room carries private events (DMs, notifications), so the joiner must prove
		// who they are with their access token. Accepts { userId, token } or a token in the handshake.
		const token = (payload && typeof payload === "object" && typeof payload.token === "string" && payload.token)
			|| (typeof socket.handshake?.auth?.token === "string" && socket.handshake.auth.token)
			|| null;
		if (!token) {
			socket.emit("joinUserRoomError", { message: "Authentication required" });
			return;
		}
		let userId;
		let decoded;
		try {
			decoded = jwt.verify(token, SOCKET_JWT_SECRET);
			userId = String(decoded.id || decoded.userId || "").trim();
		} catch {
			socket.emit("joinUserRoomError", { message: "Invalid or expired token" });
			return;
		}
		const requestedId = payload && typeof payload === "object" ? payload.userId : null;
		if (!userId || (requestedId && String(requestedId) !== userId)) {
			socket.emit("joinUserRoomError", { message: "Token does not match user" });
			return;
		}

		// A deleted account must not get back in with a token that has not expired yet.
		try {
			if (!(await isTokenCurrent(decoded))) {
				socket.emit("joinUserRoomError", { message: "Invalid or expired token" });
				return;
			}
		} catch {
			socket.emit("joinUserRoomError", { message: "Please try again" });
			return;
		}
		if (!socket.connected) return;

		// If socket previously joined under a different userId, clean up previous association
		if (socket.userId && socket.userId !== userId) socket.leave(socket.userId);
		if (socket.userId && socket.userId !== userId && onlineUsers.has(socket.userId)) {
			onlineUsers.get(socket.userId).delete(socket.id);
			if (onlineUsers.get(socket.userId).size === 0) {
				onlineUsers.delete(socket.userId);
			}
		}

		socket.userId = userId;
		socket.join(userId);

		if (!onlineUsers.has(userId)) {
			onlineUsers.set(userId, new Set());
		}
		onlineUsers.get(userId).add(socket.id);

		io.emit("onlineUsersUpdate", Array.from(onlineUsers.keys()));
		console.log(`User ${userId} joined their personal room (socket: ${socket.id})`);
		
		// Also update lastActive on connect just in case
		try {
			const User = require("./models/User");
			await User.findByIdAndUpdate(userId, { lastActive: Date.now() });
		} catch (err) {
			console.error("Error updating lastActive on join:", err);
		}
	});

	socket.on("typing", (receiverId) => {
		if (socket.userId) {
			socket.to(receiverId).emit("typing", { senderId: socket.userId });
		}
	});

	
	socket.on("joinPostRoom", (postId) => {
		if (postId && typeof postId === "string") {
			socket.join(`post_${postId}`);
		}
	});

	socket.on("leavePostRoom", (postId) => {
		if (postId && typeof postId === "string") {
			socket.leave(`post_${postId}`);
		}
	});
	const activeCommentTyping = new Map();

	const resolveCommentTypingScope = async (rawPostId) => {
		if (!socket.userId || !rawPostId || !mongoose.isValidObjectId(rawPostId)) return null;
		const Post = require("./models/Post");
		const User = require("./models/User");
		let postQuery = Post.findById(rawPostId);
		if (postQuery && typeof postQuery.lean === "function") postQuery = postQuery.lean();
		const post = await postQuery;
		if (!post || post.isFlagged || post.status === "quarantined" || post.status === "deleted") return null;

		let userQuery = User.findById(socket.userId);
		if (userQuery && typeof userQuery.select === "function") userQuery = userQuery.select("name role");
		if (userQuery && typeof userQuery.lean === "function") userQuery = userQuery.lean();
		const user = await userQuery;
		const userName = user?.name || "Member";
		const isAdmin = user?.role === "admin";
		const postAuthorId = post.authorId ? String(post.authorId) : "";
		const isAuthor = Boolean(postAuthorId && postAuthorId === String(socket.userId));

		const isPublic = !post.visibility || post.visibility === "PUBLIC";
		if (isPublic) {
			return { postId: String(post._id), userName, isPublic: true, rooms: null };
		}

		if (post.visibility === "ONLY_ME") {
			if (!isAuthor && !isAdmin) return null;
			return { postId: String(post._id), userName, isPublic: false, rooms: [postAuthorId].filter(Boolean) };
		}

		// FRIENDS_ONLY
		let authorQuery = User.findById(post.authorId);
		if (authorQuery && typeof authorQuery.select === "function") authorQuery = authorQuery.select("friends");
		if (authorQuery && typeof authorQuery.lean === "function") authorQuery = authorQuery.lean();
		const authorUser = await authorQuery;
		const friendIds = Array.isArray(authorUser?.friends)
			? authorUser.friends.map((f) => String(f?._id || f))
			: [];
		const isFriend = friendIds.includes(String(socket.userId));
		if (!isAuthor && !isAdmin && !isFriend) return null;
		const rooms = [...new Set([postAuthorId, ...friendIds].filter(Boolean))];
		return { postId: String(post._id), userName, isPublic: false, rooms };
	};

	const emitCommentTypingEvent = (scope, eventName) => {
		if (!scope) return;
		const payload = {
			postId: scope.postId,
			userId: socket.userId,
			userName: scope.userName,
			socketId: socket.id,
		};
		if (scope.isPublic) {
			socket.broadcast.emit(eventName, payload);
		} else if (Array.isArray(scope.rooms) && scope.rooms.length > 0) {
			socket.to(scope.rooms).emit(eventName, payload);
		}
	};

	socket.on("commentTyping", async (data) => {
		try {
			// Typing fires on every keystroke: reuse the access check from this typing burst
			// (cleared on stop/disconnect) instead of querying the database each time.
			const cachedScope = data?.postId ? activeCommentTyping.get(String(data.postId)) : null;
			const scope = cachedScope || await resolveCommentTypingScope(data?.postId);
			if (!scope) return;
			activeCommentTyping.set(scope.postId, scope);
			emitCommentTypingEvent(scope, "commentTyping");
		} catch (err) {
			console.error("Error handling commentTyping:", err?.message || err);
		}
	});

	socket.on("commentStopTyping", async (data) => {
		try {
			const rawPostId = data?.postId ? String(data.postId) : "";
			const scope = activeCommentTyping.get(rawPostId) || await resolveCommentTypingScope(rawPostId);
			if (!scope) return;
			activeCommentTyping.delete(scope.postId);
			emitCommentTypingEvent(scope, "commentStopTyping");
		} catch (err) {
			console.error("Error handling commentStopTyping:", err?.message || err);
		}
	});

	socket.on("stopTyping", (receiverId) => {
		if (socket.userId) {
			socket.to(receiverId).emit("stopTyping", { senderId: socket.userId });
		}
	});

	socket.on("disconnect", async () => {
		if (activeCommentTyping.size > 0) {
			for (const scope of activeCommentTyping.values()) {
				emitCommentTypingEvent(scope, "commentStopTyping");
			}
			activeCommentTyping.clear();
		}
		if (socket.userId) {
			const userSockets = onlineUsers.get(socket.userId);
			if (userSockets) {
				userSockets.delete(socket.id);
				if (userSockets.size === 0) {
					onlineUsers.delete(socket.userId);
					io.emit("onlineUsersUpdate", Array.from(onlineUsers.keys()));
					socket.broadcast.emit("stopTyping", { senderId: socket.userId });
					
					try {
						const User = require("./models/User");
						await User.findByIdAndUpdate(socket.userId, { lastActive: Date.now() });
					} catch (err) {
						console.error("Error updating lastActive on disconnect:", err);
					}
				}
			}
		}
		console.log("Socket disconnected:", socket.id);
	});
});

const errorHandler = require("./middleware/errorHandler");

app.get("/api/status", async (req, res, next) => {
	try {
		const statusMessage = await getRacStatus();
		res.json({ message: statusMessage });
	} catch (error) {
		next(error);
	}
});

app.get("/api/schedule/weekly", (req, res, next) => {
	try {
		const weeklyData = getWeeklySchedule();
		res.json(weeklyData);
	} catch (error) {
		next(error);
	}
});

// Global error handler must be defined after all other routes and middleware
// JSON 404 for unknown /api/* routes
app.use('/api', (req, res) => res.status(404).json({ message: 'Not found' }));

app.use(errorHandler);

if (process.env.NODE_ENV !== "test") {
	server.listen(PORT, () => {
		console.log(`Server is running on port: ${PORT}`);
	});
	require('./utils/cronJobs')();
}

module.exports = { app, server, io, isOriginAllowed, onlineUsers, corsOptions, apiLimiter, inspectStartupMemory };
