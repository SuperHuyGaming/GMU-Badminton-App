const User = require("../models/User");

// Looks up names once, and returns a function that turns an id into { _id, name }, including for an
// account that is gone.
const memberNames = async (ids) => {
	const people = await User.find({ _id: { $in: [...new Set(ids.map(String))] } }).select("name").lean();
	const names = new Map(people.map((p) => [String(p._id), p.name]));
	return (id) => ({ _id: String(id), name: names.get(String(id)) || "Deleted user" });
};

module.exports = { memberNames };
