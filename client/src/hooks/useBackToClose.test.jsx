import { describe, it, expect } from "vitest";
import { useState } from "react";
import { render, screen, fireEvent } from "@testing-library/react";
import { MemoryRouter, Routes, Route, Link, useLocation, useNavigate } from "react-router-dom";
import useBackToClose from "./useBackToClose";

// Stands in for the phone's back swipe / the browser's Back.
function BrowserBack() {
	const navigate = useNavigate();
	return <button onClick={() => navigate(-1)}>Browser back</button>;
}

function Inbox() {
	const [open, setOpen] = useState(false);
	useBackToClose(open, () => setOpen(false));
	return (
		<>
			<p data-testid="where">{useLocation().pathname}</p>
			{open ? <button onClick={() => setOpen(false)}>Close</button> : <button onClick={() => setOpen(true)}>Open report</button>}
			{open && <p>Report details</p>}
		</>
	);
}

const renderInbox = () =>
	render(
		<MemoryRouter initialEntries={["/admin", "/admin/feedback"]} initialIndex={1}>
			<Routes>
				<Route path="/admin" element={<Link to="/admin/feedback">Feedback</Link>} />
				<Route path="/admin/feedback" element={<Inbox />} />
			</Routes>
			<BrowserBack />
		</MemoryRouter>,
	);

describe("useBackToClose", () => {
	it("closes the full-screen view when you go back, and stays on the page", () => {
		renderInbox();
		fireEvent.click(screen.getByText("Open report"));
		expect(screen.getByText("Report details")).toBeInTheDocument();

		fireEvent.click(screen.getByText("Browser back"));
		expect(screen.queryByText("Report details")).not.toBeInTheDocument();
		expect(screen.getByTestId("where")).toHaveTextContent("/admin/feedback");
	});

	it("removes its history entry when closed with its own button, so the next back leaves the page", () => {
		renderInbox();
		fireEvent.click(screen.getByText("Open report"));
		fireEvent.click(screen.getByText("Close"));
		expect(screen.getByText("Open report")).toBeInTheDocument();

		fireEvent.click(screen.getByText("Browser back"));
		expect(screen.getByText("Feedback")).toBeInTheDocument();
	});
});
