import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, fireEvent, screen } from "@testing-library/react";
import { MemoryRouter, Routes, Route, Link, useNavigate } from "react-router-dom";
import ScrollToTop from "./ScrollToTop";

function GoBack() {
	const navigate = useNavigate();
	return <button onClick={() => navigate(-1)}>Back</button>;
}

const renderApp = () =>
	render(
		<MemoryRouter initialEntries={["/admin"]}>
			<ScrollToTop />
			<Routes>
				<Route path="/admin" element={<Link to="/admin/feedback">User feedback</Link>} />
				<Route path="/admin/feedback" element={<GoBack />} />
			</Routes>
		</MemoryRouter>,
	);

describe("ScrollToTop", () => {
	beforeEach(() => {
		window.scrollTo = vi.fn();
	});

	it("opens a new page at the top", () => {
		renderApp();
		window.scrollTo.mockClear();
		fireEvent.click(screen.getByText("User feedback"));
		expect(window.scrollTo).toHaveBeenCalledWith(0, 0);
	});

	it("leaves the scroll alone when you go back", () => {
		renderApp();
		fireEvent.click(screen.getByText("User feedback"));
		window.scrollTo.mockClear();
		fireEvent.click(screen.getByText("Back"));
		expect(window.scrollTo).not.toHaveBeenCalled();
	});
});
