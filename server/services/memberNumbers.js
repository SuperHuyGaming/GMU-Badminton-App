const TRIES = 5;

// Saves a new member under a free "UID-12345". The number is random, so now and then it is already taken.
async function saveNewMember(user) {
	for (let left = TRIES; ; left -= 1) {
		user.internalId = `UID-${Math.floor(10000 + Math.random() * 90000)}`;
		try {
			return await user.save();
		} catch (err) {
			if (!(err?.code === 11000 && err.keyPattern?.internalId) || left <= 1) throw err;
		}
	}
}

module.exports = { saveNewMember };
