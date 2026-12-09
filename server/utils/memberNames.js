const User = require("../models/User");

// Looks up names once, and returns a function that turns an id into { _id, name }, including for an
// account that is gone. `withEmail` adds the email, to tell people with similar names apart.
const memberNames = async (ids, { withEmail = false } = {}) => {
	const people = await User.find({ _id: { $in: [...new Set(ids.map(String))] } }).select(withEmail ? "name email" : "name").lean();
	const found = new Map(people.map((p) => [String(p._id), p]));
	return (id) => {
		const p = found.get(String(id));
		return { _id: String(id), name: p ? p.name?.trim() || "No name" : "Deleted user", ...(withEmail && p && { email: p.email }) };
	};
};

module.exports = { memberNames };
