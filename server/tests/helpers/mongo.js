// Starts a real test database. Two test files starting at once can be given the same free port: try again.
const { MongoMemoryServer, MongoMemoryReplSet } = require("mongodb-memory-server");

const retrying = async (start) => {
	for (let left = 3; ; left -= 1) {
		try {
			return await start();
		} catch (err) {
			if (left === 0 || !/already in use/i.test(String(err?.message))) throw err;
		}
	}
};

const startMongo = () => retrying(() => MongoMemoryServer.create());
// Transactions need a replica set.
const startMongoReplSet = () => retrying(() => MongoMemoryReplSet.create({ replSet: { count: 1 } }));

module.exports = { startMongo, startMongoReplSet };
