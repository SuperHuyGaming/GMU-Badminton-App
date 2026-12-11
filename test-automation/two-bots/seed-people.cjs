// Adds five fake club members to the LOCAL test site, for testing by hand (you, Claude in Chrome,
// or Gemini in Chrome). Start the test site first:  node run-all.cjs --serve   then:  node seed-people.cjs
//
// Everyone signs in with the same fixture password as twobots.cjs (it only exists in the in-memory
// test database, which is thrown away when run-all stops):
//   anna.test@gmu.edu, ben.test@gmu.edu, cara.test@gmu.edu, dev.test@gmu.edu  - members, all friends
//   ada.test@gmu.edu                                                           - also an admin
// It never touches a real database: it refuses any address that isn't this computer.
const fs = require("fs");
const path = require("path");

const uri = fs.readFileSync(path.join(__dirname, "mongo-uri.txt"), "utf8").trim();
if (!/^mongodb:\/\/(127\.0\.0\.1|localhost)[:/]/.test(uri)) throw new Error("Refusing: the database is not on this computer.");
const mongoose = require("mongoose"); // run with NODE_PATH pointing at server/node_modules, like run-all
const API = "http://localhost:5199";
const PASSWORD = "TwoBots!2026";
const people = [
	["Anna", "Lee"],
	["Ben", "Cho"],
	["Cara", "Diaz"],
	["Dev", "Patel"],
	["Ada", "Admin"],
];

(async () => {
	const ids = {};
	for (const [first, last] of people) {
		const email = `${first.toLowerCase()}.test@gmu.edu`;
		const res = await fetch(`${API}/api/auth/register`, {
			method: "POST",
			headers: { "Content-Type": "application/json" },
			body: JSON.stringify({ firstName: first, lastName: last, email, password: PASSWORD, skillLevel: "C Level" }),
		});
		const body = await res.json();
		if (!res.ok) throw new Error(`${email}: ${body.message || res.status}`);
		ids[first.toLowerCase()] = new mongoose.Types.ObjectId(String(body.user._id || body.user.id));
	}
	await mongoose.connect(uri);
	const users = mongoose.connection.collection("users");
	const all = Object.values(ids);
	for (const id of all) {
		await users.updateOne(
			{ _id: id },
			{ $set: { onboardingComplete: true, emailVerified: true, school: "George Mason University", friends: all.filter((x) => !x.equals(id)) } },
		);
	}
	await users.updateOne({ _id: ids.ada }, { $set: { role: "admin" } });
	await mongoose.disconnect();
	console.log("Added Anna, Ben, Cara, Dev (friends with each other) and Ada (admin). Open http://localhost:5175");
})().catch((err) => {
	console.error(err.message || err);
	process.exit(1);
});
