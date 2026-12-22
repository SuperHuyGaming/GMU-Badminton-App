// server/services/openGroups.js
// Which group chats people have on screen right now, so a new message doesn't also buzz the phone
// of someone reading it. Each connection joins a room per open group; nothing is ever sent to these
// rooms, they are only looked at before a phone notification goes out.
const mongoose = require("mongoose");

const roomOf = (groupId) => `open-group:${groupId}`;

/** Follows what one connection has open (events from client useGroupChat.js). */
function trackOpenGroups(socket) {
	const onValid = (act) => (groupId) => {
		if (typeof groupId === "string" && mongoose.isValidObjectId(groupId)) act(roomOf(groupId));
	};
	socket.on("groupOpened", onValid((room) => socket.join(room)));
	socket.on("groupClosed", onValid((room) => socket.leave(room)));
}

/** The user ids with this group on screen. A user's own room (server.js) names who a connection is. */
async function usersWithGroupOpen(io, groupId) {
	try {
		const connections = await io.in(roomOf(groupId)).fetchSockets();
		return new Set(connections.flatMap((c) => [...c.rooms]));
	} catch {
		return new Set(); // can't tell, so notify as usual
	}
}

module.exports = { trackOpenGroups, usersWithGroupOpen };
