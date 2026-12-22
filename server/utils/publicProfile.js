// What other people get about a member: exactly what the profile page and the chat details show.
// A list of what may go out, not of what to hide, so a field added to User later stays private.
// Friends are separate, because the member chooses who sees them (routes/profile.js).
const PUBLIC_FIELDS = ["_id", "name", "skillLevel", "bio", "preferredPlay", "racket", "profilePic", "coverPic", "homeUniversity", "badges", "createdAt"];

const publicProfile = (user) => {
	const plain = typeof user.toObject === "function" ? user.toObject() : user;
	return Object.fromEntries(PUBLIC_FIELDS.filter((field) => plain[field] !== undefined).map((field) => [field, plain[field]]));
};

module.exports = { PUBLIC_FIELDS, publicProfile };
