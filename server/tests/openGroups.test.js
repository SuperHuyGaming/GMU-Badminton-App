// Which groups people have on screen, over real connections (services/openGroups.js).
const http = require("http");
const { Server } = require("socket.io");
const { io: connect } = require("socket.io-client");
const { trackOpenGroups, usersWithGroupOpen } = require("../services/openGroups");

const GROUP = "64b000000000000000000001";
let server;
let io;
let client;

beforeEach(async () => {
	server = http.createServer();
	io = new Server(server);
	io.on("connection", (socket) => {
		socket.join("ben"); // the user's own room, as server.js does after checking the token
		trackOpenGroups(socket);
	});
	await new Promise((r) => server.listen(0, "127.0.0.1", r));
	client = connect(`http://127.0.0.1:${server.address().port}`, { transports: ["websocket"] });
	await new Promise((r) => client.on("connect", r));
});
afterEach(async () => {
	client.close();
	await io.close();
});

const until = async (check) => {
	for (let i = 0; i < 100; i += 1) {
		if (await check()) return true;
		await new Promise((r) => setTimeout(r, 20));
	}
	return false;
};
const benHasItOpen = async () => (await usersWithGroupOpen(io, GROUP)).has("ben");

it("knows who has a group open, until they close it", async () => {
	expect(await benHasItOpen()).toBe(false);
	client.emit("groupOpened", GROUP);
	expect(await until(benHasItOpen)).toBe(true);
	client.emit("groupClosed", GROUP);
	expect(await until(async () => !(await benHasItOpen()))).toBe(true);
});

it("forgets someone whose connection drops", async () => {
	client.emit("groupOpened", GROUP);
	expect(await until(benHasItOpen)).toBe(true);
	client.close();
	expect(await until(async () => !(await benHasItOpen()))).toBe(true);
});

it("ignores anything that isn't a group id", async () => {
	client.emit("groupOpened", { any: "thing" });
	client.emit("groupOpened", "ben");
	client.emit("groupOpened", GROUP);
	expect(await until(benHasItOpen)).toBe(true);
	const [connection] = await io.fetchSockets();
	expect([...connection.rooms].sort()).toEqual([connection.id, "ben", `open-group:${GROUP}`].sort());
});

it("says nobody when it can't tell, so people are still notified", async () => {
	expect((await usersWithGroupOpen(undefined, GROUP)).size).toBe(0);
});
