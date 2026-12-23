const { ipKeyGenerator } = require("express-rate-limit");

// Rate limits count per signed-in user, not per IP: many students share one campus IP address.
// Use after authMiddleware, which says who is asking.
const perUserKey = (req) => {
	const uid = req.user && (req.user.id || req.user.userId || req.user._id);
	return uid ? `user:${uid}` : ipKeyGenerator(req.ip);
};

module.exports = { perUserKey };
