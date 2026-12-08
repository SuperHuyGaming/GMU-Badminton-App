const User = require("../models/User");

// Sends a live update to signed-in admins only. Best effort: the action it reports has already
// been saved, so a failure here must never fail the request.
module.exports = async function notifyAdmins(io, event, payload) {
	if (!io) return;
	try {
		const admins = await User.find({ role: "admin" }).select("_id").lean();
		const rooms = admins.map((a) => String(a._id));
		// With no rooms Socket.IO would send to everyone.
		if (rooms.length > 0) io.to(rooms).emit(event, payload);
	} catch (err) {
		console.error("[notifyAdmins] failed:", err?.message || err);
	}
};
