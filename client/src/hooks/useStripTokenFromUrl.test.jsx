import { render } from "@testing-library/react";
import { describe, it, expect, beforeEach } from "vitest";
import { useStripTokenFromUrl } from "./useStripTokenFromUrl";

function Probe() {
	useStripTokenFromUrl();
	return null;
}

describe("useStripTokenFromUrl", () => {
	beforeEach(() => {
		window.history.replaceState({ keep: "router-state" }, "", "/reset-password?token=SECRET123&utm=x#top");
	});

	it("removes the one-time token from the address bar and history, keeping the rest", () => {
		render(<Probe />);
		expect(window.location.pathname).toBe("/reset-password");
		expect(window.location.search).toBe("?utm=x");
		expect(window.location.hash).toBe("#top");
		expect(window.location.href).not.toContain("SECRET123");
		expect(window.history.state).toEqual({ keep: "router-state" });
	});

	it("leaves an address without a token alone", () => {
		window.history.replaceState(null, "", "/verify-email");
		render(<Probe />);
		expect(window.location.pathname + window.location.search).toBe("/verify-email");
	});
});
