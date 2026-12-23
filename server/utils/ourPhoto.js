// A chat photo must be an image our upload route put in our own Cloudinary account (routes/upload.js).
// Any other address stays a link: showing it as a picture would tell its owner who opened the chat.
const isOurPhoto = (url) => {
	if (typeof url !== "string" || url.length > 500) return false;
	const start = `https://res.cloudinary.com/${process.env.CLOUDINARY_CLOUD_NAME || "mock_cloud"}/image/upload/`;
	// Exactly what an upload gives back: a version, any folders, then the file name.
	return url.startsWith(start) && /^v\d+\/(?:[\w-]+\/)*[\w-]+\.\w+$/.test(url.slice(start.length));
};

// One-to-one photos are stored as an address in the text, and only the server knows which account is
// ours, so it tells the app which messages to show as a picture.
const markPhoto = (message) => {
	if (!message || message.isDeletedByAdmin || !isOurPhoto(message.content)) return message;
	const plain = typeof message.toObject === "function" ? message.toObject() : message;
	return { ...plain, isPhoto: true };
};

module.exports = { isOurPhoto, markPhoto };
