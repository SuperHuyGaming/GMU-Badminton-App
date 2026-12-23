// Saves a notification for one member and shows it at once if they are online.
const Notification = require("../models/Notification");

const sendNotification = async (io, targetUserId, message, link) => {
	if (!targetUserId || targetUserId === "000000000000000000000000") return;
	const notif = new Notification({ targetUserId, message, link });
	await notif.save();
	if (io) io.to(targetUserId.toString()).emit("newNotification", notif);
};

module.exports = { sendNotification };
