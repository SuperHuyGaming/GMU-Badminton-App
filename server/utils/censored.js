// A message as members may get it: the text of one an admin removed never leaves the server.
const REMOVED = "Message removed by an admin";

const censored = (message) => {
	if (!message?.isDeletedByAdmin) return message;
	const plain = typeof message.toObject === "function" ? message.toObject() : message;
	return { ...plain, content: REMOVED };
};

module.exports = { censored };
