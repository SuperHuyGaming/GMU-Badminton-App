// server/routes/feedback.js
const express = require("express");
const mongoose = require("mongoose");
const jwt = require("jsonwebtoken");
const xss = require("xss");
const multer = require("multer");
const rateLimit = require("express-rate-limit");
const Feedback = require("../models/Feedback");
const Notification = require("../models/Notification");
const { authMiddleware, adminMiddleware } = require("../middleware/auth");
const notifyAdmins = require("../utils/notifyAdmins");
const isEmail = require("../utils/isEmail");
const { readPage, readSearch } = require("../utils/listQuery");
const { cloudinary } = require("../config/cloudinary");

const VALID_TYPES = ["bug", "feedback", "feature"];
const VALID_STATUSES = ["pending", "in_progress", "resolved", "dismissed"];
const VALID_SEVERITIES = ["low", "medium", "high", "critical"];

// Projection for list rows: drops image data and keeps only the count.
const LIST_PROJECTION = {
	type: 1,
	title: 1,
	description: 1,
	severity: 1,
	pageUrl: 1,
	user: 1,
	userName: 1,
	userEmail: 1,
	status: 1,
	adminNotes: 1,
	createdAt: 1,
	updatedAt: 1,
	imageCount: { $cond: [{ $isArray: "$images" }, { $size: "$images" }, 0] },
};

// Strips image data from a report before sending it over live sockets.
const toListRow = (doc) => {
	const raw = typeof doc?.toObject === "function" ? doc.toObject() : doc || {};
	const { images, save, ...rest } = raw;
	void save;
	return {
		...rest,
		imageCount: Array.isArray(images) ? images.length : Number(raw.imageCount) || 0,
	};
};

const router = express.Router();
const { JWT_SECRET } = require("../config/jwtSecret");

// Rate limiter for feedback submissions to prevent spam attacks
const feedbackSubmitLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	max: process.env.NODE_ENV === "test" ? 1000 : 100, // per address, which a whole club can share; each picture counts too
	skip: (req) => req.method === "OPTIONS",
	message: { message: "Too many feedback submissions from this IP. Please try again after 15 minutes." },
});

// Multer storage for attached screenshots / bug photos (5MB max)
const storage = multer.memoryStorage();
const upload = multer({
	storage,
	limits: { fileSize: 5 * 1024 * 1024 },
	fileFilter: (req, file, cb) => {
		const allowedMimes = ["image/jpeg", "image/png", "image/webp", "image/gif"];
		if (allowedMimes.includes(file.mimetype)) {
			cb(null, true);
		} else {
			cb(new Error("Invalid file format. Only JPEG, PNG, WEBP, and GIF images are allowed."));
		}
	},
});

// Optional auth helper: if bearer token is attached and valid, populates req.user
const optionalAuthMiddleware = (req, res, next) => {
	const authHeader = req.header("Authorization");
	if (!authHeader) return next();

	try {
		const token = authHeader.split(" ")[1];
		if (token) {
			const decoded = jwt.verify(token, JWT_SECRET);
			req.user = decoded;
			if (req.user) {
				const normalizedId = (req.user.userId || req.user.id || req.user._id || "").toString();
				req.user.id = normalizedId;
				req.user.userId = normalizedId;
			}
		}
	} catch {
		// Non-fatal: if token is expired or malformed, continue as guest
	}
	next();
};

// ==========================================
// IMAGE UPLOAD (Public & Authenticated)
// ==========================================

router.post(
	"/upload",
	feedbackSubmitLimiter,
	(req, res, next) => {
		upload.single("image")(req, res, (err) => {
			if (err instanceof multer.MulterError) {
				return res.status(400).json({ message: err.message || "File upload error" });
			} else if (err) {
				return res.status(400).json({ message: err.message });
			}
			next();
		});
	},
	async (req, res) => {
		try {
			if (!req.file) {
				return res.status(400).json({ message: "No image file provided." });
			}

			const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
			if (cloudName && cloudName !== "mock_cloud" && process.env.NODE_ENV !== "test" && cloudinary?.uploader) {
				return cloudinary.uploader
					.upload_stream(
						{
							folder: "gmu-badminton/feedback",
							resource_type: "image",
							transformation: [{ width: 1600, height: 1600, crop: "limit", quality: "auto" }],
						},
						(error, result) => {
							if (error) {
								console.error("Cloudinary upload failed, falling back to data URL:", error);
								const fallbackDataUrl = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;
								return res.json({ success: true, imageUrl: fallbackDataUrl });
							}
							return res.json({ success: true, imageUrl: result.secure_url });
						}
					)
					.end(req.file.buffer);
			}

			// Local / test fallback: return data URL
			const dataUrl = `data:${req.file.mimetype};base64,${req.file.buffer.toString("base64")}`;
			res.json({ success: true, imageUrl: dataUrl });
		} catch (err) {
			console.error("Feedback image upload error:", err);
			res.status(500).json({ message: "Failed to upload image. Please try again." });
		}
	}
);

// ==========================================
// PUBLIC USER SUBMISSION
// ==========================================

router.post("/", feedbackSubmitLimiter, optionalAuthMiddleware, async (req, res) => {
	try {
		const { type, title, description, severity, pageUrl, userName, userEmail, images, imageUrls } = req.body;

		// Validation: Type
		const feedbackType = VALID_TYPES.includes(type) ? type : "bug";

		// Validation: Title
		if (!title || typeof title !== "string" || !title.trim()) {
			return res.status(400).json({ message: "Please provide a subject or title for your report." });
		}
		if (title.trim().length < 3) {
			return res.status(400).json({ message: "Title must be at least 3 characters long." });
		}
		if (title.trim().length > 150) {
			return res.status(400).json({ message: "Title cannot exceed 150 characters." });
		}

		// Validation: Description
		if (!description || typeof description !== "string" || !description.trim()) {
			return res.status(400).json({ message: "Please provide detailed description of the feedback or issue." });
		}
		if (description.trim().length < 5) {
			return res.status(400).json({ message: "Description must be at least 5 characters long." });
		}
		if (description.trim().length > 3000) {
			return res.status(400).json({ message: "Description cannot exceed 3000 characters." });
		}

		// Validation: Severity
		const feedbackSeverity = VALID_SEVERITIES.includes(severity) ? severity : "medium";

		// Validation: Optional Email
		if (userEmail && typeof userEmail === "string" && userEmail.trim()) {
			if (!isEmail(userEmail.trim())) {
				return res.status(400).json({ message: "Please provide a valid email address." });
			}
		}

		// Sanitize & limit attached pictures / screenshots (max 4 images)
		const rawImages = Array.isArray(images) ? images : Array.isArray(imageUrls) ? imageUrls : [];
		const cleanImages = rawImages
			.filter((img) => typeof img === "string" && img.trim())
			.slice(0, 4)
			.map((img) => {
				const trimmed = img.trim();
				if (trimmed.startsWith("data:image/")) {
					return trimmed.slice(0, 7 * 1024 * 1024);
				}
				return xss(trimmed.slice(0, 1000));
			});

		// Determine user ownership
		let userId = null;
		let cleanUserName = "Anonymous User";
		let cleanUserEmail = "";

		if (req.user && req.user.id) {
			userId = req.user.id;
			cleanUserName = req.user.username || req.user.name || "Authenticated User";
			cleanUserEmail = req.user.email || "";
		}

		if (userName && typeof userName === "string" && userName.trim()) {
			cleanUserName = xss(userName.trim().slice(0, 100));
		}
		if (userEmail && typeof userEmail === "string" && userEmail.trim()) {
			cleanUserEmail = xss(userEmail.trim().slice(0, 100));
		}

		const cleanTitle = xss(title.trim().slice(0, 150));
		const cleanDescription = xss(description.trim().slice(0, 3000));
		const cleanPageUrl = typeof pageUrl === "string" ? xss(pageUrl.trim().slice(0, 500)) : "";

		const feedback = new Feedback({
			type: feedbackType,
			title: cleanTitle,
			description: cleanDescription,
			severity: feedbackType === "bug" ? feedbackSeverity : "medium",
			pageUrl: cleanPageUrl,
			user: userId,
			userName: cleanUserName,
			userEmail: cleanUserEmail,
			status: "pending",
			images: cleanImages,
		});

		await feedback.save();

		// Realtime socket notification for admins (list-row shape, no image data)
		await notifyAdmins(req.io || req.app?.get("io"), "feedbackCreated", toListRow(feedback));

		res.status(201).json({
			success: true,
			message: "Thank you for your feedback! Our team has received your submission.",
			feedback,
		});
	} catch (err) {
		console.error("Error creating feedback:", err);
		res.status(500).json({ message: "Failed to submit feedback. Please try again." });
	}
});

// ==========================================
// ADMIN MANAGEMENT ROUTES (Admins Only)
// ==========================================

router.get("/admin", authMiddleware, adminMiddleware, async (req, res) => {
	try {
		const { status, type, severity } = req.query;
		const { page, limit, skip } = readPage(req.query);
		const query = {};

		// Only allow known string values so query operators (?status[$ne]=x) never reach Mongo.
		if (typeof status === "string" && VALID_STATUSES.includes(status)) {
			query.status = status;
		}
		// One type, or several separated by commas ("feedback,feature").
		const types = typeof type === "string"
			? type.split(",").filter((t) => VALID_TYPES.includes(t))
			: [];
		const typeFilter = types.length > 1 ? { type: { $in: types } } : types.length === 1 ? { type: types[0] } : {};
		Object.assign(query, typeFilter);

		// The status numbers cover the whole page, so they don't change as its type filter or search does.
		const scope = typeof req.query.scope === "string"
			? req.query.scope.split(",").filter((t) => VALID_TYPES.includes(t))
			: [];
		const countFilter = scope.length > 0 ? { type: { $in: scope } } : {};

		if (typeof severity === "string" && VALID_SEVERITIES.includes(severity)) {
			query.severity = severity;
		}

		const search = readSearch(req.query.q);
		if (search) {
			query.$or = [{ title: search }, { description: search }, { userName: search }];
		}

		const [feedbackList, total, scopeTotal, pending, inProgress, resolved, dismissed] = await Promise.all([
			Feedback.aggregate([
				{ $match: query },
				{ $sort: { createdAt: -1, _id: -1 } },
				{ $skip: skip },
				{ $limit: limit },
				{ $project: LIST_PROJECTION },
			]),
			Feedback.countDocuments(query),
			Feedback.countDocuments(countFilter),
			Feedback.countDocuments({ ...countFilter, status: "pending" }),
			Feedback.countDocuments({ ...countFilter, status: "in_progress" }),
			Feedback.countDocuments({ ...countFilter, status: "resolved" }),
			Feedback.countDocuments({ ...countFilter, status: "dismissed" }),
		]);

		res.json({
			feedback: feedbackList,
			total,
			page,
			limit,
			counts: {
				total: scopeTotal,
				pending,
				inProgress,
				resolved,
				dismissed,
			},
		});
	} catch (err) {
		console.error("Error fetching feedback list:", err);
		res.status(500).json({ message: "Server error fetching feedback" });
	}
});

router.get("/admin/:id", authMiddleware, adminMiddleware, async (req, res) => {
	try {
		const { id } = req.params;
		if (!mongoose.isValidObjectId(id)) {
			return res.status(400).json({ message: "Invalid feedback ID format." });
		}

		const query = Feedback.findById(id).populate("user", "name email firstName lastName role");
		const feedback = typeof query?.lean === "function" ? await query.lean() : await query;
		if (!feedback) {
			return res.status(404).json({ message: "Feedback report not found." });
		}

		res.json({ feedback });
	} catch (err) {
		console.error("Error fetching feedback detail:", err);
		res.status(500).json({ message: "Server error fetching feedback" });
	}
});

router.patch("/admin/:id", authMiddleware, adminMiddleware, async (req, res) => {
	try {
		const { id } = req.params;
		if (!mongoose.isValidObjectId(id)) {
			return res.status(400).json({ message: "Invalid feedback ID format." });
		}

		const feedback = await Feedback.findById(id);
		if (!feedback) {
			return res.status(404).json({ message: "Feedback report not found." });
		}

		const { status, adminNotes, images } = req.body;

		if (status) {
			if (typeof status !== "string" || !VALID_STATUSES.includes(status)) {
				return res.status(400).json({ message: "Invalid status value." });
			}
			feedback.status = status;
		}

		if (adminNotes !== undefined && typeof adminNotes === "string") {
			feedback.adminNotes = xss(adminNotes.trim().slice(0, 1000));
		}

		if (images !== undefined && Array.isArray(images)) {
			feedback.images = images
				.filter((img) => typeof img === "string" && img.trim())
				.slice(0, 4)
				.map((img) => (img.trim().startsWith("data:image/") ? img.trim() : xss(img.trim().slice(0, 1000))));
		}

		await feedback.save();

		await notifyAdmins(req.io || req.app?.get("io"), "feedbackUpdated", toListRow(feedback));

		res.json({
			success: true,
			message: "Feedback report updated successfully.",
			feedback,
		});
	} catch (err) {
		console.error("Error updating feedback:", err);
		res.status(500).json({ message: "Server error updating feedback" });
	}
});

router.post("/admin/:id/reply", authMiddleware, adminMiddleware, async (req, res) => {
	try {
		if (!mongoose.isValidObjectId(req.params.id)) {
			return res.status(400).json({ message: "Invalid feedback ID format." });
		}
		const text = typeof req.body?.reply === "string" ? req.body.reply.trim() : "";
		if (!text || text.length > 500) {
			return res.status(400).json({ message: "Write a reply of up to 500 characters." });
		}
		const feedback = await Feedback.findById(req.params.id);
		if (!feedback) return res.status(404).json({ message: "Feedback report not found." });
		if (!feedback.user) {
			return res.status(400).json({ message: "This was sent by a guest, so there is no account to reply to." });
		}

		// Told first: a reply is only shown as sent once the member has it.
		const notification = await Notification.create({
			targetUserId: String(feedback.user),
			message: `Reply to your report "${feedback.title}": ${text}`,
			link: "/",
			type: "feedback_reply",
		});
		feedback.reply = text;
		feedback.repliedAt = new Date();
		await feedback.save();
		const io = req.io || req.app?.get("io");
		if (io) io.to(String(feedback.user)).emit("newNotification", notification);
		// Another admin with the same report open sees it is answered.
		await notifyAdmins(io, "feedbackUpdated", toListRow(feedback));

		res.json({ reply: feedback.reply, repliedAt: feedback.repliedAt });
	} catch (err) {
		console.error("Error replying to feedback:", err);
		res.status(500).json({ message: "Could not send the reply. Please try again." });
	}
});

router.delete("/admin/:id", authMiddleware, adminMiddleware, async (req, res) => {
	try {
		const { id } = req.params;
		if (!mongoose.isValidObjectId(id)) {
			return res.status(400).json({ message: "Invalid feedback ID format." });
		}

		const deleted = await Feedback.findByIdAndDelete(id);
		if (!deleted) {
			return res.status(404).json({ message: "Feedback report not found." });
		}

		await notifyAdmins(req.io || req.app?.get("io"), "feedbackDeleted", id);

		res.json({
			success: true,
			message: "Feedback report permanently deleted.",
		});
	} catch (err) {
		console.error("Error deleting feedback:", err);
		res.status(500).json({ message: "Server error deleting feedback" });
	}
});

module.exports = router;
