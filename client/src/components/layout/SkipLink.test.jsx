import { describe, it, expect } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import SkipLink from "./SkipLink";

describe("SkipLink", () => {
	it("points at the main landmark and moves focus to it", () => {
		render(
			<>
				<SkipLink />
				<main id="main-content">Page</main>
			</>
		);
		const link = screen.getByRole("link", { name: "Skip to main content" });
		expect(link).toHaveAttribute("href", "#main-content");
		fireEvent.click(link);
		expect(document.activeElement).toBe(document.getElementById("main-content"));
	});
});
