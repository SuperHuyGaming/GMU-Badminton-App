const { isStandaloneReplicaSetError } = require('../utils/transactionHelper');

describe('isStandaloneReplicaSetError', () => {
	it('treats the driver error from a MongoDB without replica set as "no transactions here"', () => {
		// What the driver throws on a standalone server once a session is used; without this the
		// friend routes answered 500 instead of using the no-transaction path.
		const err = new Error('This MongoDB deployment does not support retryable writes. Please add retryWrites=false to your connection string.');
		expect(isStandaloneReplicaSetError(err)).toBe(true);
	});

	it('still recognises the server-side standalone errors', () => {
		expect(isStandaloneReplicaSetError({ code: 20 })).toBe(true);
		expect(isStandaloneReplicaSetError(new Error('Transaction numbers are only allowed on a replica set member or mongos'))).toBe(true);
	});

	it('does not swallow unrelated errors', () => {
		expect(isStandaloneReplicaSetError(new Error('E11000 duplicate key error'))).toBe(false);
		expect(isStandaloneReplicaSetError(Object.assign(new Error('Write conflict'), { code: 112 }))).toBe(false);
	});
});
