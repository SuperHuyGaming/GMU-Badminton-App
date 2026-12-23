import { describe, it, expect, afterEach, vi } from "vitest";
import { getApiBaseUrl, normalizeApiBaseUrl } from "./apiBaseUrl";

describe("apiBaseUrl", () => {
	afterEach(() => {
		vi.unstubAllEnvs();
	});

	it("prepends https:// to a bare host and trims trailing slashes", () => {
		expect(normalizeApiBaseUrl("gmu-badminton-api.onrender.com")).toBe("https://gmu-badminton-api.onrender.com");
		expect(normalizeApiBaseUrl("  gmu-badminton-api.onrender.com///  ")).toBe("https://gmu-badminton-api.onrender.com");
	});

	it("keeps existing http:// and https:// schemes without duplicating them", () => {
		expect(normalizeApiBaseUrl("http://localhost:5000/")).toBe("http://localhost:5000");
		expect(normalizeApiBaseUrl("https://api.example.com//")).toBe("https://api.example.com");
	});

	it("returns an empty string for blank values and preserves relative paths", () => {
		expect(normalizeApiBaseUrl("")).toBe("");
		expect(normalizeApiBaseUrl("   ")).toBe("");
		expect(normalizeApiBaseUrl("/")).toBe("");
		expect(normalizeApiBaseUrl("/api-proxy/")).toBe("/api-proxy");
	});

	it("reads and normalizes VITE_API_URL in getApiBaseUrl", () => {
		vi.stubEnv("VITE_API_URL", "gmu-badminton-api.onrender.com");
		expect(getApiBaseUrl()).toBe("https://gmu-badminton-api.onrender.com");
	});
});
