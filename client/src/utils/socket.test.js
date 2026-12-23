import { afterEach, beforeEach, it, expect, vi } from "vitest";

const fake = vi.hoisted(() => ({ handlers: {}, connect: null }));
vi.mock("socket.io-client", () => ({
	io: vi.fn(() => ({ on: (event, fn) => { fake.handlers[event] = fn; }, connect: () => fake.connect() })),
}));

beforeEach(() => {
	fake.connect = vi.fn();
	vi.useFakeTimers();
});
afterEach(() => vi.useRealTimers());

it("keeps trying to reconnect, however long the phone was offline", async () => {
	const { io } = await import("socket.io-client");
	await import("./socket");
	const options = io.mock.calls[0][1];
	expect(options.reconnection).not.toBe(false);
	expect(options.reconnectionAttempts ?? Infinity).toBe(Infinity);
	expect(options.reconnectionDelayMax).toBeLessThanOrEqual(10000);
});

it("connects again after the server ended the connection, which the library doesn't", async () => {
	await import("./socket");
	fake.handlers.disconnect("transport close");
	vi.advanceTimersByTime(5000);
	expect(fake.connect).not.toHaveBeenCalled();
	fake.handlers.disconnect("io server disconnect");
	vi.advanceTimersByTime(5000);
	expect(fake.connect).toHaveBeenCalledTimes(1);
});
