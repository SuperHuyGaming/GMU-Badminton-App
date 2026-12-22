// A chat photo must be an image our upload route put in our own Cloudinary account (routes/upload.js).
// Any other address stays a link: showing it as a picture would tell its owner who opened the chat.
const isOurPhoto = (url) => {
	if (typeof url !== "string" || url.length > 500) return false;
	let parsed;
	try {
		parsed = new URL(url);
	} catch {
		return false;
	}
	const cloud = process.env.CLOUDINARY_CLOUD_NAME || "mock_cloud";
	return parsed.protocol === "https:" && parsed.hostname === "res.cloudinary.com" && parsed.pathname.startsWith(`/${cloud}/image/upload/`) && !parsed.search && !parsed.hash;
};

// One-to-one photos are stored as an address in the text, and only the server knows which account is
// ours, so it tells the app which messages to show as a picture.
const markPhoto = (message) => {
	if (!message || message.isDeletedByAdmin || !isOurPhoto(message.content)) return message;
	const plain = typeof message.toObject === "function" ? message.toObject() : message;
	return { ...plain, isPhoto: true };
};

module.exports = { isOurPhoto, markPhoto };
