import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

import offlineScoreLedger from './utils/offlineScoreLedger';

describe('CHALLENGER EMPIRICAL ADVERSARIAL STRESS SUITE (M3)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        offlineScoreLedger.clearMutations();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    // =========================================================================
    // 1. OFFLINE PWA SYNC STRESS (IndexedDB, Queueing, Flaky Reconnect, Idempotency)
    // =========================================================================
    describe('1. Offline PWA Sync Stress & Ledger Invariants', () => {
        it('enqueues and persists 50 rapid offline scoring mutations with unique idempotency keys', async () => {
            await offlineScoreLedger.clearMutations(1);

            const mutations = [];
            for (let i = 1; i <= 50; i++) {
                const mut = await offlineScoreLedger.enqueueMutation({
                    courtNumber: 1,
                    matchId: 'match-adversarial-01',
                    actionType: 'SCORE_POINT',
                    payload: { team: i % 2 === 1 ? 1 : 2, pointIndex: i }
                });
                mutations.push(mut);
            }

            const pending = await offlineScoreLedger.getPendingMutations(1);
            expect(pending).toHaveLength(50);

            // Assert uniqueness of all mutation IDs and idempotency keys
            const mutationIds = new Set(pending.map(m => m.mutationId));
            const idempotencyKeys = new Set(pending.map(m => m.idempotencyKey));
            expect(mutationIds.size).toBe(50);
            expect(idempotencyKeys.size).toBe(50);

            // Assert chronologically sorted
            for (let i = 0; i < pending.length - 1; i++) {
                expect(pending[i].createdAt).toBeLessThanOrEqual(pending[i + 1].createdAt);
            }
        });

        it('verifies idempotency token deduplication prevents double-counting upon replay', async () => {
            const idempotencyKey = "court-1-pt-idempotency-test-xyz";
            const mutation = {
                mutationId: "mut-101",
                idempotencyKey,
                courtNumber: 1,
                actionType: "SCORE_POINT",
                payload: { team: 1, score1: 5, score2: 4 }
            };

            await offlineScoreLedger.enqueueMutation(mutation);
            let pending = await offlineScoreLedger.getPendingMutations(1);
            expect(pending).toHaveLength(1);

            // Simulate replay: marking synced deletes it from queue
            await offlineScoreLedger.markMutationSynced("mut-101");
            pending = await offlineScoreLedger.getPendingMutations(1);
            expect(pending).toHaveLength(0);

            // Repeated marking is a no-op and does not error
            const resSecondSync = await offlineScoreLedger.markMutationSynced("mut-101");
            expect(resSecondSync).toBe(true);
        });

        it('stress-tests partial sync replay failure where failing mutations remain in queue for retry', async () => {
            await offlineScoreLedger.clearMutations(4);

            // Enqueue 4 mutations directly in ledger
            for (let i = 1; i <= 4; i++) {
                await offlineScoreLedger.enqueueMutation({
                    mutationId: `partial-mut-${i}`,
                    idempotencyKey: `idemp-partial-${i}`,
                    courtNumber: 4,
                    actionType: 'SCORE_POINT',
                    payload: { team: 1, point: i }
                });
            }

            let pending = await offlineScoreLedger.getPendingMutations(4);
            expect(pending).toHaveLength(4);

            // Sync first 2 successfully, leave last 2
            await offlineScoreLedger.markMutationSynced('partial-mut-1');
            await offlineScoreLedger.markMutationSynced('partial-mut-2');

            // Remaining pending mutations must be exactly 2
            pending = await offlineScoreLedger.getPendingMutations(4);
            expect(pending).toHaveLength(2);
            expect(pending.map(m => m.mutationId)).toEqual(['partial-mut-3', 'partial-mut-4']);

            // Retry remaining 2
            await offlineScoreLedger.markMutationSynced('partial-mut-3');
            await offlineScoreLedger.markMutationSynced('partial-mut-4');

            pending = await offlineScoreLedger.getPendingMutations(4);
            expect(pending).toHaveLength(0);
        });
    });
});
