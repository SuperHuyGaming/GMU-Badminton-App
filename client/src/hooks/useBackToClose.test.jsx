import { describe, it, expect } from "vitest";
import { StrictMode, useState } from "react";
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

// A full-screen report sheet with a viewer that opens on top of it (admin review queue on a phone).
function Sheets() {
	const [sheet, setSheet] = useState(false);
	const [viewer, setViewer] = useState(false);
	useBackToClose(sheet, () => setSheet(false), "review");
	return (
		<>
			{!sheet && <button onClick={() => setSheet(true)}>Open sheet</button>}
			{sheet && <p>Sheet</p>}
			{sheet && !viewer && <button onClick={() => setViewer(true)}>Open viewer</button>}
			{sheet && viewer && <Viewer onClose={() => setViewer(false)} />}
		</>
	);
}
function Viewer({ onClose }) {
	const close = useBackToClose(true, onClose, "viewer");
	return (
		<>
			<p>Viewer</p>
			<button onClick={close}>Close viewer</button>
		</>
	);
}
const renderSheets = () =>
	render(
		<MemoryRouter initialEntries={["/admin"]}>
			<Routes>
				<Route path="/admin" element={<Sheets />} />
			</Routes>
			<BrowserBack />
		</MemoryRouter>,
	);

describe("useBackToClose", () => {
	it("keeps the sheet open when a second view opens on top of it, and Back closes one at a time", () => {
		renderSheets();
		fireEvent.click(screen.getByText("Open sheet"));
		fireEvent.click(screen.getByText("Open viewer"));
		expect(screen.getByText("Viewer")).toBeInTheDocument();
		expect(screen.getByText("Sheet")).toBeInTheDocument();

		fireEvent.click(screen.getByText("Browser back"));
		expect(screen.queryByText("Viewer")).not.toBeInTheDocument();
		expect(screen.getByText("Sheet")).toBeInTheDocument();

		fireEvent.click(screen.getByText("Browser back"));
		expect(screen.queryByText("Sheet")).not.toBeInTheDocument();
	});

	it("adds one entry per view in StrictMode too (dev runs effects twice), so one Back closes one view", () => {
		render(
			<StrictMode>
				<MemoryRouter initialEntries={["/admin"]}>
					<Routes>
						<Route path="/admin" element={<Sheets />} />
					</Routes>
					<BrowserBack />
				</MemoryRouter>
			</StrictMode>,
		);
		fireEvent.click(screen.getByText("Open sheet"));
		fireEvent.click(screen.getByText("Open viewer"));
		fireEvent.click(screen.getByText("Browser back"));
		expect(screen.queryByText("Viewer")).not.toBeInTheDocument();
		fireEvent.click(screen.getByText("Browser back"));
		expect(screen.queryByText("Sheet")).not.toBeInTheDocument();
	});

	it("opens again after closing with its own button, and Back still closes it", () => {
		render(
			<StrictMode>
				<MemoryRouter initialEntries={["/admin", "/admin/feedback"]} initialIndex={1}>
					<Routes>
						<Route path="/admin" element={<Link to="/admin/feedback">Feedback</Link>} />
						<Route path="/admin/feedback" element={<Inbox />} />
					</Routes>
					<BrowserBack />
				</MemoryRouter>
			</StrictMode>,
		);
		fireEvent.click(screen.getByText("Open report"));
		fireEvent.click(screen.getByText("Close"));
		fireEvent.click(screen.getByText("Open report"));
		fireEvent.click(screen.getByText("Browser back"));
		expect(screen.queryByText("Report details")).not.toBeInTheDocument();
		expect(screen.getByTestId("where")).toHaveTextContent("/admin/feedback");
	});

	it("closing the top view with its own button leaves the sheet open, and Back then closes the sheet", () => {
		renderSheets();
		fireEvent.click(screen.getByText("Open sheet"));
		fireEvent.click(screen.getByText("Open viewer"));
		fireEvent.click(screen.getByText("Close viewer"));
		expect(screen.getByText("Sheet")).toBeInTheDocument();

		fireEvent.click(screen.getByText("Browser back"));
		expect(screen.queryByText("Sheet")).not.toBeInTheDocument();
	});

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
