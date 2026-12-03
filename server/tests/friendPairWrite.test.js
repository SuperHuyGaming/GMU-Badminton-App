const { writeFriendPair, FriendStateChangedError, isWriteConflict } = require('../utils/friendPairWrite');

const makeUserModel = (...results) => {
	const updateOne = jest.fn();
	for (const r of results) {
		if (r instanceof Error) updateOne.mockRejectedValueOnce(r);
		else updateOne.mockResolvedValueOnce(r);
	}
	return { updateOne };
};

const plan = {
	first: {
		filter: { _id: 'bob', friendRequests: 'alice' },
		update: { $pull: { friendRequests: 'alice' }, $addToSet: { friends: 'alice' } },
		undo: { $pull: { friends: 'alice' }, $addToSet: { friendRequests: 'alice' } },
		claim: true,
		lostMessage: 'No pending friend request from this user',
		lostStatus: 400,
	},
	second: {
		filter: { _id: 'alice' },
		update: { $pull: { sentFriendRequests: 'bob' }, $addToSet: { friends: 'bob' } },
	},
};

describe('writeFriendPair', () => {
	it('writes the claimed side first, then the other side', async () => {
		const User = makeUserModel({ matchedCount: 1, modifiedCount: 1 }, { matchedCount: 1, modifiedCount: 1 });

		await writeFriendPair(User, plan);

		expect(User.updateOne).toHaveBeenNthCalledWith(1, plan.first.filter, plan.first.update);
		expect(User.updateOne).toHaveBeenNthCalledWith(2, plan.second.filter, plan.second.update);
	});

	it('stops before touching the other user when the claim was already taken (e.g. cancelled a moment ago)', async () => {
		const User = makeUserModel({ matchedCount: 0, modifiedCount: 0 });

		await expect(writeFriendPair(User, plan)).rejects.toMatchObject({
			name: 'FriendStateChangedError',
			status: 400,
			message: 'No pending friend request from this user',
		});
		expect(User.updateOne).toHaveBeenCalledTimes(1);
	});

	it('undoes the first write when the second one fails, so both users stay consistent', async () => {
		const boom = new Error('network blip');
		const User = makeUserModel({ matchedCount: 1, modifiedCount: 1 }, boom, { matchedCount: 1 });
		const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

		await expect(writeFriendPair(User, plan)).rejects.toBe(boom);

		expect(User.updateOne).toHaveBeenNthCalledWith(3, { _id: 'bob' }, plan.first.undo);
		errSpy.mockRestore();
	});

	it('inside a transaction it passes the session and leaves rollback to the transaction', async () => {
		const session = { id: 's1' };
		const boom = new Error('write failed');
		const User = makeUserModel({ matchedCount: 1 }, boom);

		await expect(writeFriendPair(User, { ...plan, session })).rejects.toBe(boom);

		expect(User.updateOne).toHaveBeenNthCalledWith(1, plan.first.filter, plan.first.update, { session });
		expect(User.updateOne).toHaveBeenNthCalledWith(2, plan.second.filter, plan.second.update, { session });
		expect(User.updateOne).toHaveBeenCalledTimes(2);
	});

	it('reports a failed undo loudly instead of hiding it', async () => {
		const User = makeUserModel({ matchedCount: 1 }, new Error('second failed'), new Error('undo failed'));
		const errSpy = jest.spyOn(console, 'error').mockImplementation(() => {});

		await expect(writeFriendPair(User, plan)).rejects.toThrow('second failed');

		expect(errSpy).toHaveBeenCalledWith(expect.stringContaining('could not undo'), expect.anything());
		errSpy.mockRestore();
	});

	it('treats a write without a result (test doubles) as done, not as a lost claim', async () => {
		const User = makeUserModel(undefined, undefined);
		await expect(writeFriendPair(User, plan)).resolves.toBeUndefined();
	});
});

describe('isWriteConflict', () => {
	it('recognises MongoDB write conflicts from two transactions touching the same user', () => {
		expect(isWriteConflict({ code: 112 })).toBe(true);
		expect(isWriteConflict({ codeName: 'WriteConflict' })).toBe(true);
		expect(isWriteConflict({ hasErrorLabel: (l) => l === 'TransientTransactionError' })).toBe(true);
		expect(isWriteConflict(new Error('other'))).toBe(false);
		expect(isWriteConflict(new FriendStateChangedError())).toBe(false);
	});
});
