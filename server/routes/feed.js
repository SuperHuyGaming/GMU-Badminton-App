const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const ActivityFeed = require("../models/ActivityFeed");
const Post = require("../models/Post");
const { authMiddleware } = require("../middleware/auth");
const User = require("../models/User");
const { parseDateRange } = require("../utils/dateRange");
const feedCache = require("../utils/feedCache");
const crypto = require("crypto");

const normalizeSavedIds = (list) =>
	Array.isArray(list)
		? list
			.map((id) => (id && typeof id === "object" && id._id ? id._id.toString() : (id ? String(id) : "")))
			.filter(Boolean)
		: [];

const getMergedSavedIds = (user) => {
	const merged = [];
	const seen = new Set();
	for (const id of [...normalizeSavedIds(user?.bookmarkedPosts), ...normalizeSavedIds(user?.savedPosts)]) {
		if (!seen.has(id)) {
			seen.add(id);
			merged.push(id);
		}
	}
	return merged;
};

// Most-recently-saved first, deduplicated valid ObjectId strings
const getOrderedSavedIds = (user) => {
	const ordered = [];
	const seen = new Set();
	const sources = [
		...normalizeSavedIds(user?.bookmarkedPosts).reverse(),
		...normalizeSavedIds(user?.savedPosts).reverse(),
	];
	for (const id of sources) {
		if (mongoose.isValidObjectId(id) && !seen.has(id)) {
			seen.add(id);
			ordered.push(id);
		}
	}
	return ordered;
};

// Every feed item carries its post's visibility (legacy rows without the field are PUBLIC) and,
// for post items, the underlying Post id so clients can match live socket updates.
const normalizeFeedItem = (item) => {
	if (!item || typeof item !== "object") return item;
	const normalized = { ...item, visibility: item.visibility || "PUBLIC" };
	if (item.type === "post" && item.referenceId) normalized.postId = item.referenceId;
	return normalized;
};

const isFeedOriginalInteractable = (post) =>
	Boolean(post && !post.isFlagged && !post.pendingReview && post.status !== "quarantined" && post.status !== "deleted");

const canFeedViewerSeeOriginal = (post, viewer) => {
	if (!post) return false;
	const vis = post.visibility || "PUBLIC";
	if (vis === "PUBLIC") return true;
	if (!viewer) return false;
	if (viewer.role === "admin") return true;
	const viewerId = viewer.id ? String(viewer.id) : "";
	if (!viewerId) return false;
	const postAuthor = post.authorId ? String(post.authorId) : "";
	if (postAuthor && postAuthor === viewerId) return true;
	if (vis === "ONLY_ME") return false;
	if (vis === "FRIENDS_ONLY") {
		return Array.isArray(viewer.friendIds) && viewer.friendIds.includes(postAuthor);
	}
	return false;
};

// Hydrate reactor avatars, current display names, and viewable originalPost previews onto feed items
const hydrateFeedReactions = async (items, viewer = null) => {
	if (!Array.isArray(items) || items.length === 0) return items;
	const reactorIds = new Set();
	const originalPostIds = [];
	items.forEach((item) => {
		if (Array.isArray(item?.reactions)) {
			item.reactions.forEach((r) => {
				if (r && r.userId) reactorIds.add(String(r.userId));
			});
		}
		if (item?.originalPostId && mongoose.isValidObjectId(item.originalPostId)) {
			originalPostIds.push(item.originalPostId);
		}
	});

	const originalPostMap = {};
	if (originalPostIds.length > 0 && typeof Post.find === "function") {
		try {
			let origQuery = Post.find({ _id: { $in: originalPostIds } });
			if (origQuery && typeof origQuery.select === "function") {
				origQuery = origQuery.select("_id title content authorName authorId imageUrl imageUrls category createdAt tags visibility status isFlagged pendingReview");
			}
			if (origQuery && typeof origQuery.lean === "function") {
				origQuery = origQuery.lean();
			}
			const originalPosts = (await origQuery) || [];
			if (Array.isArray(originalPosts)) {
				originalPosts.forEach((op) => {
					if (!op || !op._id) return;
					if (!isFeedOriginalInteractable(op)) return;
					if (!canFeedViewerSeeOriginal(op, viewer)) return;
					originalPostMap[String(op._id)] = op;
					if (op.authorId) reactorIds.add(String(op.authorId));
				});
			}
		} catch (_) { /* best-effort hydration */ }
	}

	const validIds = Array.from(reactorIds).filter((id) => mongoose.isValidObjectId(id));
	const userMap = {};
	if (validIds.length > 0 && typeof User.find === "function") {
		try {
			let query = User.find({ _id: { $in: validIds } });
			if (query && typeof query.select === "function") query = query.select("_id name profilePic");
			if (query && typeof query.lean === "function") query = query.lean();
			const users = (await query) || [];
			if (Array.isArray(users)) {
				users.forEach((u) => {
					if (u && u._id) {
						userMap[String(u._id)] = { name: u.name, profilePic: u.profilePic || "" };
					}
				});
			}
		} catch (_) { /* best-effort hydration */ }
	}
	return items.map((item) => {
		const normalized = normalizeFeedItem(item);
		if (normalized?.originalPostId) {
			const orig = originalPostMap[String(normalized.originalPostId)];
			if (orig) {
				const origAuthorInfo = orig.authorId ? userMap[String(orig.authorId)] : null;
				normalized.originalPost = {
					_id: orig._id,
					title: orig.title,
					content: orig.content,
					authorName: orig.authorName,
					authorId: orig.authorId,
					authorPic: origAuthorInfo?.profilePic || orig.authorPic || "",
					imageUrl: orig.imageUrl,
					imageUrls: orig.imageUrls,
					category: orig.category,
					createdAt: orig.createdAt,
					tags: orig.tags,
				};
				normalized.originalPostUnavailable = false;
			} else {
				delete normalized.originalPost;
				normalized.originalPostUnavailable = true;
			}
		}
		if (Array.isArray(normalized?.reactions) && normalized.reactions.length > 0) {
			normalized.reactions = normalized.reactions.map((r) => {
				if (!r) return r;
				const info = r.userId ? userMap[String(r.userId)] : null;
				return {
					...r,
					userName: info?.name || r.userName || "Player",
					profilePic: info?.profilePic || r.profilePic || "",
				};
			});
		}
		return normalized;
	});
};

// Short fingerprint of the friend list: a friendship change produces a new feed cache key even if
// the explicit invalidation in routes/friends.js ran on another server instance.
const friendsFingerprint = (friendIds) => {
	if (!friendIds.length) return "0";
	return crypto.createHash("md5").update([...friendIds].sort().join(",")).digest("hex").slice(0, 12);
};

// Safely moves any existing top-level visibility $or into an $and array and appends the new condition
const addAndCondition = (matchStage, condition) => {
	if (!condition) return;
	if (matchStage.$and) {
		matchStage.$and.push(condition);
	} else if (matchStage.$or) {
		const visibilityOr = matchStage.$or;
		delete matchStage.$or;
		matchStage.$and = [
			{ $or: visibilityOr },
			condition
		];
	} else {
		matchStage.$and = [condition];
	}
};

// Trending tags aggregation endpoint (Cached with 2-minute TTL)
router.get("/trending-tags", async (req, res, next) => {
	try {
		const cached = feedCache.get("trending_tags");
		if (cached) {
			if (req.headers["if-none-match"] === cached.etag) {
				return res.status(304).end();
			}
			res.setHeader("ETag", cached.etag);
			res.setHeader("X-Feed-Cache", "HIT");
			return res.json(cached.data);
		}

		const twoDaysAgo = new Date(Date.now() - 48 * 60 * 60 * 1000);
		let tagsAggregation = await ActivityFeed.aggregate([
			{
				$match: {
					status: { $nin: ["quarantined", "deleted"] },
					isFlagged: { $ne: true },
					pendingReview: { $ne: true },
					$or: [{ visibility: "PUBLIC" }, { visibility: { $exists: false } }],
					createdAt: { $gte: twoDaysAgo },
					tags: { $exists: true, $ne: [] }
				}
			},
			{ $unwind: "$tags" },
			{
				$project: {
					tag: { $trim: { input: { $toLower: "$tags" } } }
				}
			},
			{ $match: { tag: { $ne: "" } } },
			{
				$group: {
					_id: "$tag",
					count: { $sum: 1 }
				}
			},
			{ $sort: { count: -1, _id: 1 } },
			{ $limit: 10 },
			{
				$project: {
					_id: 0,
					tag: "$_id",
					count: 1
				}
			}
		]);

		// Fallback to recent tags across all time if sparse in last 48h
		if (tagsAggregation.length < 3) {
			tagsAggregation = await ActivityFeed.aggregate([
				{
					$match: {
						status: { $nin: ["quarantined", "deleted"] },
						isFlagged: { $ne: true },
						pendingReview: { $ne: true },
						$or: [{ visibility: "PUBLIC" }, { visibility: { $exists: false } }],
						tags: { $exists: true, $ne: [] }
					}
				},
				{ $unwind: "$tags" },
				{
					$project: {
						tag: { $trim: { input: { $toLower: "$tags" } } }
					}
				},
				{ $match: { tag: { $ne: "" } } },
				{
					$group: {
						_id: "$tag",
						count: { $sum: 1 }
					}
				},
				{ $sort: { count: -1, _id: 1 } },
				{ $limit: 10 },
				{
					$project: {
						_id: 0,
						tag: "$_id",
						count: 1
					}
				}
			]);
		}

		const payload = { tags: tagsAggregation };
		const etag = feedCache.set("trending_tags", payload, 120);
		res.setHeader("ETag", etag);
		res.setHeader("X-Feed-Cache", "MISS");
		return res.json(payload);
	} catch (err) {
		next(err);
	}
});

// Exported so an admin can see a member's feed (routes/adminMembers.js).
const feedHandler = async (req, res, next) => {
	try {
		const allowedTabs = ["saved", "latest", "top", "foryou", "activity", "recent_activity", "recent"];
		const tab = allowedTabs.includes(req.query.tab) ? req.query.tab : "foryou";
		const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 20));
		const cursor = req.query.cursor; // The _id of the last item
		// Use the sessionTime passed from the client, or default to now if not provided
		const parsedSessionTime = req.query.sessionTime ? parseInt(req.query.sessionTime, 10) : NaN;
		const sessionTime = !isNaN(parsedSessionTime) ? new Date(parsedSessionTime) : new Date();

		const userDoc = await User.findById(req.user.id).select("skillLevel bookmarkedPosts savedPosts friends");
		const currentUser = userDoc || { skillLevel: "Beginner", bookmarkedPosts: [], savedPosts: [], friends: [] };
		const mergedSavedIds = getMergedSavedIds(currentUser);

		const rawQuerySearch = typeof req.query.search === "string"
			? req.query.search
			: (typeof req.query.q === "string" ? req.query.q : (Array.isArray(req.query.search) && typeof req.query.search[0] === "string" ? req.query.search[0] : ""));
		const rawSearch = rawQuerySearch.trim().slice(0, 100);

		const { start: dateStart, end: dateEnd } = parseDateRange(req.query);

		const friendIds = Array.isArray(currentUser.friends)
			? currentUser.friends.map(f => (f._id ? f._id.toString() : f.toString()))
			: [];

		// Cache check (keyed on the friend list too, so FRIENDS_ONLY visibility is never stale)
		const cacheKey = `feed:${req.user?.id || 'anon'}:${friendsFingerprint(friendIds)}:${tab}:${typeof req.query.tag === 'string' ? req.query.tag.trim().toLowerCase().replace(/^#/, '') : ''}:${req.query.category || ''}:${rawSearch}:${req.query.dateRange || ''}:${req.query.tzOffset || ''}:${dateStart ? dateStart.getTime() : ''}:${dateEnd ? dateEnd.getTime() : ''}:${cursor || 'root'}:${limit}:${currentUser.skillLevel}:${req.user?.role || ''}`;
		const cached = feedCache.get(cacheKey);
		if (cached) {
			if (req.headers["if-none-match"] === cached.etag) {
				return res.status(304).end();
			}
			res.setHeader("ETag", cached.etag);
			res.setHeader("X-Feed-Cache", "HIT");
			return res.json(cached.data);
		}

		const userId = req.user.id ? req.user.id.toString() : "";
		const viewer = { id: userId, role: req.user?.role || "user", friendIds };
		const userObjId = mongoose.isValidObjectId(userId) ? new mongoose.Types.ObjectId(userId) : null;
		const friendObjIds = friendIds
			.filter(id => mongoose.isValidObjectId(id))
			.map(id => new mongoose.Types.ObjectId(id));

		const visibilityOr = [
			{ visibility: 'PUBLIC' },
			{ visibility: { $exists: false } },
		];
		if (userObjId) {
			visibilityOr.push({ authorId: userObjId });
			visibilityOr.push({ authorId: userId });
		} else if (userId) {
			visibilityOr.push({ authorId: userId });
		}
		if (friendIds.length > 0) {
			visibilityOr.push({
				visibility: 'FRIENDS_ONLY',
				authorId: { $in: [...friendIds, ...friendObjIds] }
			});
		}

		// Posts held for spam review are only shown to their own author (flagged pendingReview: true)
		const selfAuthorIds = [userId, userObjId].filter(Boolean);
		let matchStage = {
			status: { $nin: ["quarantined", "deleted"] },
			isFlagged: { $ne: true },
			$nor: [{ pendingReview: true, authorId: { $nin: selfAuthorIds } }],
			$or: visibilityOr
		};

		if (req.query.tag && typeof req.query.tag === "string") {
			const cleanTag = req.query.tag.trim().replace(/^#/, "").slice(0, 50);
			if (cleanTag) {
				const escaped = cleanTag.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
				matchStage.tags = { $regex: new RegExp(`^#?${escaped}$`, "i") };
			}
		}

		if (req.query.category && typeof req.query.category === "string" && req.query.category.toLowerCase() !== "all") {
			const cat = req.query.category.trim().toLowerCase().slice(0, 50);
			if (cat === "find_partner") {
				matchStage.category = { $in: ["find_partner", "meetup_rally", "challenge_match"] };
			} else if (cat === "gear_exchange") {
				matchStage.category = { $in: ["gear_exchange", "gear_review"] };
			} else if (cat === "match_result") {
				const matchResultOr = [
					{ category: "match_result" },
					{ category: { $in: [null, ""] }, type: "match" }
				];
				addAndCondition(matchStage, { $or: matchResultOr });
			} else if (cat === "general") {
				const generalOr = [
					{ category: { $in: ["general", "qa_forum", "training", "match_result"] } },
					{ category: { $in: [null, ""] } }
				];
				addAndCondition(matchStage, { $or: generalOr });
			} else {
				matchStage.category = cat;
			}
		}

		if (dateStart || dateEnd) {
			matchStage.createdAt = matchStage.createdAt || {};
			if (dateStart) matchStage.createdAt.$gte = dateStart;
			if (dateEnd) matchStage.createdAt.$lte = dateEnd;
		}

		if (rawSearch) {
			const escaped = rawSearch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
			const searchRegex = new RegExp(escaped, 'i');
			const searchOr = [
				{ title: { $regex: searchRegex } },
				{ content: { $regex: searchRegex } },
				{ authorName: { $regex: searchRegex } },
				{ tags: searchRegex },
				{ "matchDetails.court": { $regex: searchRegex } },
				{ "matchDetails.partner": { $regex: searchRegex } },
				{ "matchDetails.opponents": searchRegex },
				{ "playerMatchmaking.preferredCourt": { $regex: searchRegex } },
				{ "gearDetails.brand": { $regex: searchRegex } },
				{ "gearDetails.gearType": { $regex: searchRegex } },
				{ team1: searchRegex },
				{ team2: searchRegex }
			];

			addAndCondition(matchStage, { $or: searchOr });
		}

		let lastDoc = null;
		if (cursor && cursor !== "null") {
			if (!mongoose.isValidObjectId(cursor)) {
				return res.status(400).json({ message: "Invalid cursor ID format." });
			}
			lastDoc = await ActivityFeed.findById(cursor);
		}

		if (tab === "saved") {
			matchStage.pendingReview = { $ne: true };
			const orderedSavedIds = getOrderedSavedIds(currentUser);
			let candidateIds = orderedSavedIds;
			if (cursor && cursor !== "null") {
				const cursorPostId = lastDoc?.referenceId ? String(lastDoc.referenceId) : String(cursor);
				const cursorIdx = orderedSavedIds.indexOf(cursorPostId);
				if (cursorIdx !== -1) {
					candidateIds = orderedSavedIds.slice(cursorIdx + 1);
				}
			}

			let feedItems = [];
			let hasMore = false;
			if (candidateIds.length > 0) {
				matchStage.referenceId = { $in: candidateIds };
				matchStage.type = "post";

				const rawItems = await ActivityFeed.find(matchStage)
					.sort({ createdAt: -1 })
					.limit(Math.max(candidateIds.length, limit + 1))
					.lean();

				const orderIndex = new Map(candidateIds.map((id, idx) => [id, idx]));
				const sortedItems = (Array.isArray(rawItems) ? [...rawItems] : []).sort((a, b) => {
					const aKey = String(a?.referenceId || a?._id || "");
					const bKey = String(b?.referenceId || b?._id || "");
					const aIdx = orderIndex.has(aKey) ? orderIndex.get(aKey) : Number.MAX_SAFE_INTEGER;
					const bIdx = orderIndex.has(bKey) ? orderIndex.get(bKey) : Number.MAX_SAFE_INTEGER;
					return aIdx - bIdx;
				});

				hasMore = sortedItems.length > limit;
				feedItems = sortedItems.slice(0, limit);
			}

			const nextCursor = feedItems.length > 0 ? feedItems[feedItems.length - 1]._id : null;
			const payload = {
				feed: await hydrateFeedReactions(feedItems, viewer),
				hasMore,
				nextCursor,
				bookmarkedPosts: mergedSavedIds,
				savedPosts: mergedSavedIds
			};
			const etag = feedCache.set(cacheKey, payload, 30);
			res.setHeader("ETag", etag);
			res.setHeader("X-Feed-Cache", "MISS");
			return res.json(payload);
		}

		if (tab === "latest") {
			if (lastDoc) {
				if (lastDoc.isPinned) {
					addAndCondition(matchStage, {
						$or: [
							{ isPinned: true, createdAt: { $lt: lastDoc.createdAt } },
							{ isPinned: { $ne: true } }
						]
					});
				} else {
					matchStage.isPinned = { $ne: true };
					matchStage.createdAt = {
						...(matchStage.createdAt || {}),
						$lt: lastDoc.createdAt
					};
				}
			}
			const feedItems = await ActivityFeed.find(matchStage).sort({ isPinned: -1, createdAt: -1 }).limit(limit + 1).lean();
			const hasMore = feedItems.length > limit;
			if (hasMore) feedItems.pop();
			const nextCursor = feedItems.length > 0 ? feedItems[feedItems.length - 1]._id : null;
			const payload = {
				feed: await hydrateFeedReactions(feedItems, viewer),
				hasMore,
				nextCursor,
				bookmarkedPosts: mergedSavedIds,
				savedPosts: mergedSavedIds
			};
			const etag = feedCache.set(cacheKey, payload, 30);
			res.setHeader("ETag", etag);
			res.setHeader("X-Feed-Cache", "MISS");
			return res.json(payload);
		}

		if (tab === "recent_activity" || tab === "activity" || tab === "recent") {
			if (lastDoc) {
				const cursorActivity = lastDoc.lastActivityAt || lastDoc.createdAt;
				if (lastDoc.isPinned) {
					addAndCondition(matchStage, {
						$or: [
							{ isPinned: true, lastActivityAt: { $lt: cursorActivity } },
							{ isPinned: { $ne: true } }
						]
					});
				} else {
					matchStage.isPinned = { $ne: true };
					matchStage.lastActivityAt = {
						...(matchStage.lastActivityAt || {}),
						$lt: cursorActivity
					};
				}
			}
			const feedItems = await ActivityFeed.find(matchStage).sort({ isPinned: -1, lastActivityAt: -1, createdAt: -1 }).limit(limit + 1).lean();
			const hasMore = feedItems.length > limit;
			if (hasMore) feedItems.pop();
			const nextCursor = feedItems.length > 0 ? feedItems[feedItems.length - 1]._id : null;
			const payload = {
				feed: await hydrateFeedReactions(feedItems, viewer),
				hasMore,
				nextCursor,
				bookmarkedPosts: mergedSavedIds,
				savedPosts: mergedSavedIds
			};
			const etag = feedCache.set(cacheKey, payload, 30);
			res.setHeader("ETag", etag);
			res.setHeader("X-Feed-Cache", "MISS");
			return res.json(payload);
		}

		// ALGORITHMIC VELOCITY RANKING (Reddit Hot / HN Style) for "Top" and "For You"
		const applyVelocityRanking = async (isForYou) => {
			const pipeline = [
				{ $match: matchStage },
				{
					$addFields: {
						// Calculate age in hours relative to the fixed sessionTime
						ageInHours: {
							$divide: [
								{ $subtract: [sessionTime, "$createdAt"] },
								1000 * 60 * 60
							]
						}
					}
				},
				{
					$addFields: {
						// Prevent negative age for posts created literally milliseconds after sessionTime
						safeAgeInHours: {
							$cond: [{ $lt: ["$ageInHours", 0] }, 0, "$ageInHours"]
						},
						discoveryBoost: isForYou ? {
							$multiply: [
								{
									$cond: {
										if: { $eq: ["$authorSkillLevel", currentUser.skillLevel] },
										then: 1.5, // 50% score boost if they share the same skill level
										else: 1
									}
								},
								{
									$cond: {
										if: { $lt: ["$safeAgeInHours", 1] }, // New post freshness boost (< 1 hour old)
										then: 5, // Massive multiplier to force new posts to the top of "For You"
										else: 1
									}
								}
							]
						} : 1
					}
				},
				{
					$addFields: {
						// score = (likes + comments + 1) / (ageInHours + 2)^1.5 * discoveryBoost
						velocityScore: {
							$multiply: [
								{
									$divide: [
										{ $add: [{ $max: ["$score", 0] }, 1] }, // numerator
										{ $pow: [{ $add: ["$safeAgeInHours", 2] }, 1.5] } // denominator (gravity = 1.5)
									]
								},
								"$discoveryBoost"
							]
						}
					}
				}
			];

			if (lastDoc) {
				if (isForYou) {
					// We must recalculate the last document's exact velocityScore relative to the SAME sessionTime
					const lastDocAgeHours = Math.max(0, (sessionTime - new Date(lastDoc.createdAt)) / (1000 * 60 * 60));
					const skillB = lastDoc.authorSkillLevel === currentUser.skillLevel ? 1.5 : 1;
					const freshB = lastDocAgeHours < 1 ? 5 : 1;
					const lastDocBoost = skillB * freshB;

					const lastDocNumerator = Math.max(lastDoc.score || 0, 0) + 1;
					const lastDocDenominator = Math.pow(lastDocAgeHours + 2, 1.5);
					const lastDocVelocityScore = (lastDocNumerator / lastDocDenominator) * lastDocBoost;

					pipeline.push({
						$match: {
							$or: [
								{ velocityScore: { $lt: lastDocVelocityScore } },
								{ velocityScore: lastDocVelocityScore, _id: { $lt: lastDoc._id } }
							]
						}
					});
				} else {
					// "top" tab sorts by { isPinned: -1, score: -1, createdAt: -1, _id: -1 }
					const lastScore = lastDoc.score || 0;
					const lastCreatedAt = lastDoc.createdAt ? new Date(lastDoc.createdAt) : new Date(0);
					const afterScoreCursor = {
						$or: [
							{ score: { $lt: lastScore } },
							{ score: lastScore, createdAt: { $lt: lastCreatedAt } },
							{ score: lastScore, createdAt: lastCreatedAt, _id: { $lt: lastDoc._id } }
						]
					};
					if (lastDoc.isPinned) {
						pipeline.push({
							$match: {
								$or: [
									{ isPinned: true, ...afterScoreCursor },
									{ isPinned: { $ne: true } }
								]
							}
						});
					} else {
						pipeline.push({
							$match: {
								$and: [
									{ isPinned: { $ne: true } },
									afterScoreCursor
								]
							}
						});
					}
				}
			}

			if (isForYou) {
				pipeline.push({ $sort: { isPinned: -1, velocityScore: -1, _id: -1 } });
			} else {
				pipeline.push({ $sort: { isPinned: -1, score: -1, createdAt: -1, _id: -1 } });
			}
			pipeline.push({ $limit: limit + 1 });

			const feedItems = await ActivityFeed.aggregate(pipeline);
			const hasMore = feedItems.length > limit;
			if (hasMore) feedItems.pop();
			const nextCursor = feedItems.length > 0 ? feedItems[feedItems.length - 1]._id : null;

			const payload = {
				feed: await hydrateFeedReactions(feedItems, viewer),
				hasMore,
				nextCursor,
				bookmarkedPosts: mergedSavedIds,
				savedPosts: mergedSavedIds
			};
			const etag = feedCache.set(cacheKey, payload, 30);
			res.setHeader("ETag", etag);
			res.setHeader("X-Feed-Cache", "MISS");
			return res.json(payload);
		};

		if (tab === "top") return await applyVelocityRanking(false);
		if (tab === "foryou") return await applyVelocityRanking(true);

		res.status(400).json({ message: "Invalid tab" });
	} catch (error) {
		next(error);
	}
};

router.get("/", authMiddleware, feedHandler);

router.addAndCondition = addAndCondition;
router.feedHandler = feedHandler;

module.exports = router;
