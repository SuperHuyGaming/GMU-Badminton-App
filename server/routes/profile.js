// server/routes/profile.js
const express = require("express");
const User = require("../models/User");
const { authMiddleware, adminMiddleware } = require("../middleware/auth");
const { PUBLIC_FIELDS, publicProfile } = require("../utils/publicProfile");

const router = express.Router();
// GET: Fetch the logged-in user's profile
router.get("/", authMiddleware, async (req, res) => {
	try {
		// Find user but exclude the password and push subscriptions from the data sent to React!
		const user = await User.findById(req.user.userId).select("-password -pushSubscriptions");
		if (!user) return res.status(401).json({ message: "Session invalid or user deleted" });
		res.json(user);
	} catch (err) {
		res.status(500).json({ message: "Server error fetching profile" });
	}
});

// GET: Export all user data (GDPR Compliance - Task 10)
router.get("/export", authMiddleware, async (req, res, next) => {
    try {
        const { ZipArchive } = require("archiver");
        const Match = require("../models/Match");
        const Post = require("../models/Post");
        
        const userId = req.user.userId || req.user.id;
        
        // 1. Gather all user data
        const userProfile = await User.findById(userId).select("-password").lean();
        if (!userProfile) return res.status(404).json({ message: "User not found" });

        const userMatches = await Match.find({
            $or: [{ team1: userId }, { team2: userId }]
        }).lean();

        const userPosts = await Post.find({ authorId: userId.toString() })
            // Moderation details are for admins: who reported it, and why it was hidden.
            .select("-reports -spamReasons -hiddenBy -hiddenReason -comments.reports -comments.spamReasons -comments.replies.reports -comments.replies.spamReasons")
            .lean();

        // 2. Set headers for file download
        const safeName = (userProfile.name || "user").replace(/\s+/g, '_');
        res.setHeader("Content-Type", "application/zip");
        res.setHeader("Content-Disposition", `attachment; filename=GMU_Badminton_Export_${safeName}.zip`);

        // 3. Create zip archive stream (archiver v8 uses named class exports)
        const archive = new ZipArchive({
            zlib: { level: 9 } // Maximum compression
        });

        // Listen for errors
        archive.on("error", function (err) {
            console.error("Archive error:", err);
            res.status(500).send({ error: err.message });
        });

        // Pipe archive data to the response
        archive.pipe(res);

        // 4. Append files to the archive
        archive.append(JSON.stringify(userProfile, null, 2), { name: "profile.json" });
        archive.append(JSON.stringify(userMatches, null, 2), { name: "matches.json" });
        archive.append(JSON.stringify(userPosts, null, 2), { name: "forum_posts.json" });

        // 5. Finalize the archive (this will finish the stream and send the response)
        await archive.finalize();
    } catch (error) {
        next(error);
    }
});

// Read to work out what the viewer may see. Only the member gets these lists as they are.
const OWN_FIELDS = ["friends", "friendRequests", "sentFriendRequests", "friendsListVisibility", "rsvpedTournaments"];

// GET: Fetch a public profile by ID
router.get("/:id", authMiddleware, async (req, res) => {
	try {
		if (req.params.id === 'undefined' || req.params.id === 'null' || !req.params.id.match(/^[0-9a-fA-F]{24}$/)) {
			return res.status(404).json({ message: "User not found" });
		}
		const found = await User.findById(req.params.id).select([...PUBLIC_FIELDS, ...OWN_FIELDS].join(" "));
		if (!found) return res.status(404).json({ message: "User not found" });
		const user = typeof found.toObject === "function" ? found.toObject() : found;
		const safeUser = publicProfile(user);

		const viewerId = String(req.user?.id || req.user?.userId || "");
		const targetId = String(user._id || req.params.id);
		const isOwner = Boolean(viewerId && viewerId === targetId);

		if (isOwner) {
			for (const field of OWN_FIELDS) safeUser[field] = user[field];
		} else {
			const containsViewer = (arr) =>
				Array.isArray(arr) && arr.some((entry) => String(entry?._id || entry) === viewerId);

			const isFriend = containsViewer(user.friends);
			const hasSentRequest = containsViewer(user.friendRequests);
			const hasReceivedRequest = containsViewer(user.sentFriendRequests);

			// Received wins over sent: with crossed requests (both sent at the same instant) the viewer
			// gets an Accept button instead of a "Request Sent" that neither side could get past.
			safeUser.friendshipStatus = isFriend
				? "friends"
				: hasReceivedRequest
					? "request_received"
					: hasSentRequest
						? "request_sent"
						: "none";

			const visibility = user.friendsListVisibility || "Public";
			const canViewFriends =
				visibility === "Public" ||
				(visibility === "Friends Only" && isFriend);
			if (canViewFriends) safeUser.friends = user.friends;
		}

		res.json(safeUser);
	} catch (err) {
		res.status(500).json({ message: "Server error fetching profile" });
	}
});

const xss = require("xss");
const rateLimit = require("express-rate-limit");
const { perUserKey } = require("../utils/perUserKey");

const profileLimiter = rateLimit({
	windowMs: 15 * 60 * 1000,
	max: 20,
	keyGenerator: perUserKey,
	skip: (req) => req.method === "OPTIONS",
	message: { message: "Too many profile updates, please try again later." },
});

// PUT: Update the user's profile
router.put("/", authMiddleware, profileLimiter, async (req, res) => {
	try {
		// NEW: Destructure profilePic and coverPic from the incoming request
		const {
			name,
			firstName,
			lastName,
			skillLevel,
			bio,
			preferredPlay,
			racket,
			profilePic,
			coverPic,
			homeUniversity,
			searchRadius,
			hideFromSearch,
			onboardingComplete,
		} = req.body;

		if (firstName !== undefined && (typeof firstName !== "string" || firstName.trim() === "")) {
			return res.status(400).json({ message: "First name cannot be empty or just whitespace." });
		}

		if (lastName !== undefined && (typeof lastName !== "string" || lastName.trim() === "")) {
			return res.status(400).json({ message: "Last name cannot be empty or just whitespace." });
		}

		if (name !== undefined && (typeof name !== "string" || name.trim() === "")) {
			return res.status(400).json({ message: "Display name cannot be empty or just whitespace." });
		}

		if (bio !== undefined && typeof bio !== "string") {
			return res.status(400).json({ message: "Bio must be a string." });
		}

		if (racket !== undefined && typeof racket !== "string") {
			return res.status(400).json({ message: "Racket must be a string." });
		}

		if (homeUniversity !== undefined && typeof homeUniversity !== "string") {
			return res.status(400).json({ message: "Home university must be a string." });
		}

		if (profilePic !== undefined && typeof profilePic !== "string") {
			return res.status(400).json({ message: "Profile picture must be a valid URL string." });
		}

		if (coverPic !== undefined && typeof coverPic !== "string") {
			return res.status(400).json({ message: "Cover picture must be a valid URL string." });
		}

		if (skillLevel !== undefined && !["D Level", "C Level", "B Level"].includes(skillLevel)) {
			return res.status(400).json({ message: "Invalid skill level. Allowed values: D Level, C Level, B Level." });
		}

		if (preferredPlay !== undefined && !["Singles", "Doubles", "Mixed", "Any"].includes(preferredPlay)) {
			return res.status(400).json({ message: "Invalid preferred play. Allowed values: Singles, Doubles, Mixed, Any." });
		}

		if (searchRadius !== undefined) {
			const parsedRadius = Number(searchRadius);
			if (isNaN(parsedRadius) || parsedRadius < 0 || parsedRadius > 500) {
				return res.status(400).json({ message: "Search radius must be a number between 0 and 500." });
			}
		}

		const cleanName = (typeof name === "string") ? xss(name.trim().slice(0, 100)) : undefined;
		const cleanFirstName = (typeof firstName === "string") ? xss(firstName.trim().slice(0, 50)) : undefined;
		const cleanLastName = (typeof lastName === "string") ? xss(lastName.trim().slice(0, 50)) : undefined;
		const cleanBio = (typeof bio === "string") ? xss(bio.trim().slice(0, 500)) : undefined;
		const cleanPreferredPlay = preferredPlay;
		const cleanRacket = (typeof racket === "string") ? xss(racket.trim().slice(0, 100)) : undefined;
		const cleanHomeUniversity = (typeof homeUniversity === "string") ? xss(homeUniversity.trim().slice(0, 100)) : undefined;

		const currentUserId = req.user.id || req.user.userId;

		const updatedUser = await User.findByIdAndUpdate(
			currentUserId,
			// Tell MongoDB to update the sanitized fields
			{
				name: cleanName,
				firstName: cleanFirstName,
				lastName: cleanLastName,
				skillLevel,
				bio: cleanBio,
				preferredPlay: cleanPreferredPlay,
				racket: cleanRacket,
				profilePic,
				coverPic,
				homeUniversity: cleanHomeUniversity,
				searchRadius,
				hideFromSearch,
				// Finishing the wizard marks the account done; it can never be switched back on from here.
				onboardingComplete: onboardingComplete === true ? true : undefined,
			},
			{ new: true, runValidators: true },
		).select("-password -pushSubscriptions");

		if (!updatedUser) {
			return res.status(404).json({ message: "User not found" });
		}

		const io = req.io || req.app?.get("io");
		// Everyone with this profile open gets this, so only the public card goes out.
		if (io) io.emit("profileUpdated", publicProfile(updatedUser));

		res.json(updatedUser);
	} catch (err) {
		console.error("Error saving profile:", err);
		res.status(500).json({ message: "Server error updating profile" });
	}
});

module.exports = { router, authMiddleware, adminMiddleware };
