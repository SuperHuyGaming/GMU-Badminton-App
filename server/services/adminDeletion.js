// The club must never lose its last admin. Counting admins and then deleting is not enough: two
// admins deleting themselves at once would each still see the other. So an admin first marks their
// own account, then counts the admins who are not marked. Whoever counts second sees the other's
// mark. At worst both are refused and can try again.
const User = require("../models/User");

// A mark left behind by a crash stops counting after this long.
const MARK_LIFETIME_MS = 10 * 60 * 1000;

const releaseAdminDeletion = (userId) => User.updateOne({ _id: userId }, { $unset: { deletionStartedAt: 1 } });

async function reserveAdminDeletion(userId) {
	const now = Date.now();
	await User.updateOne({ _id: userId }, { $set: { deletionStartedAt: new Date(now) } });
	const others = await User.countDocuments({
		_id: { $ne: userId },
		role: "admin",
		deletionStartedAt: { $not: { $gt: new Date(now - MARK_LIFETIME_MS) } },
	});
	if (others > 0) return true;
	await releaseAdminDeletion(userId);
	return false;
}

module.exports = { reserveAdminDeletion, releaseAdminDeletion };
