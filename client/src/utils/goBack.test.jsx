import { describe, it, expect, beforeEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import { BrowserRouter, MemoryRouter, Routes, Route, Link, useLocation } from "react-router-dom";
import { backFallback, useGoBack } from "./goBack";

describe("backFallback", () => {
	it("gives main tabs no back button", () => {
		for (const p of ["/", "/community", "/matchmaking", "/tournaments", "/messages", "/admin", "/join/abc"]) expect(backFallback(p)).toBeNull();
	});
	it("sends detail screens up to their parent", () => {
		expect(backFallback("/post/123")).toBe("/community");
		expect(backFallback("/profile/u1")).toBe("/");
		expect(backFallback("/admin/feedback")).toBe("/admin");
		expect(backFallback("/admin/users/u1")).toBe("/admin/users");
	});
});

function Where() {
	return <p data-testid="where">{useLocation().pathname}</p>;
}
function BackHere() {
	const back = useGoBack();
	return <button onClick={back}>Back</button>;
}

describe("useGoBack in the browser", () => {
	it("stays in the app when the first page was replaced, like after signing in", () => {
		window.history.replaceState({ idx: 0, key: "signed-in", usr: null }, "", "/post/123");
		render(
			<BrowserRouter>
				<Routes>
					<Route path="/post/:id" element={<BackHere />} />
					<Route path="*" element={null} />
				</Routes>
				<Where />
			</BrowserRouter>,
		);
		fireEvent.click(screen.getByText("Back"));
		expect(screen.getByTestId("where")).toHaveTextContent("/community");
	});
});

describe("useGoBack", () => {
	// These use an in-memory router, so clear what the browser test left in window.history.
	beforeEach(() => window.history.replaceState(null, "", "/"));

	it("returns to the page you came from", () => {
		render(
			<MemoryRouter initialEntries={["/community"]}>
				<Routes>
					<Route path="/community" element={<Link to="/profile/u1">Anna</Link>} />
					<Route path="/profile/:id" element={<BackHere />} />
				</Routes>
				<Where />
			</MemoryRouter>,
		);
		fireEvent.click(screen.getByText("Anna"));
		expect(screen.getByTestId("where")).toHaveTextContent("/profile/u1");
		fireEvent.click(screen.getByText("Back"));
		expect(screen.getByTestId("where")).toHaveTextContent("/community");
	});

	it("goes to the parent page when the page was opened straight from a link", () => {
		render(
			<MemoryRouter initialEntries={["/admin/users/u1"]}>
				<Routes>
					<Route path="/admin/users/:id" element={<BackHere />} />
					<Route path="*" element={null} />
				</Routes>
				<Where />
			</MemoryRouter>,
		);
		fireEvent.click(screen.getByText("Back"));
		expect(screen.getByTestId("where")).toHaveTextContent("/admin/users");
	});
});
