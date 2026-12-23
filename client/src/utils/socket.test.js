import { it, expect, vi } from "vitest";

vi.mock("socket.io-client", () => ({ io: vi.fn(() => ({ on: vi.fn() })) }));

it("keeps trying to reconnect, however long the phone was offline", async () => {
	const { io } = await import("socket.io-client");
	await import("./socket");
	const options = io.mock.calls[0][1];
	expect(options.reconnection).not.toBe(false);
	expect(options.reconnectionAttempts ?? Infinity).toBe(Infinity);
	expect(options.reconnectionDelayMax).toBeLessThanOrEqual(10000);
});
