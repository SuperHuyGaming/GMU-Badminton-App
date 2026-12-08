import { useEffect, useState } from "react";
import {
	Alert,
	Badge,
	Box,
	Button,
	Card,
	IconButton,
	InputAdornment,
	LinearProgress,
	Pagination,
	Skeleton,
	Table,
	TableBody,
	TableCell,
	TableContainer,
	TableHead,
	TableRow,
	TextField,
	Typography,
	useMediaQuery,
	useTheme,
} from "@mui/material";
import TuneIcon from "@mui/icons-material/Tune";
import ClearIcon from "@mui/icons-material/Clear";
import SearchIcon from "@mui/icons-material/Search";
import EmptyState from "../EmptyState";
import { PAGE_SIZE } from "./useAdminList";

// A search box that waits for a pause in typing before it searches.
export function SearchBox({ label, onSearch }) {
	const [text, setText] = useState("");
	useEffect(() => {
		const timer = setTimeout(() => onSearch(text.trim()), 300);
		return () => clearTimeout(timer);
	}, [text, onSearch]);
	return (
		<TextField
			size="small"
			label={label}
			value={text}
			onChange={(e) => setText(e.target.value)}
			sx={{ flex: "1 1 240px", "& input": { fontSize: { xs: 16, md: 14 } } }}
			slotProps={{
				htmlInput: { maxLength: 100, name: "admin-search", autoComplete: "off", spellCheck: false },
				input: {
					startAdornment: (
						<InputAdornment position="start">
							<SearchIcon fontSize="small" />
						</InputAdornment>
					),
					endAdornment: text ? (
						<InputAdornment position="end">
							<IconButton size="small" edge="end" aria-label="Clear search" onClick={() => setText("")}>
								<ClearIcon fontSize="small" />
							</IconButton>
						</InputAdornment>
					) : null,
				},
			}}
		/>
	);
}

// One page of records: a table in a wide window, rows in a narrow one or on a phone. Each column is
// { key, label, render(row), renderRow?(row), primary?, width? }; the `primary` column is a phone row's
// main line, and `renderRow` is for a value that needs its label in a row ("Joined Dec 7").
// `search` always shows; on a phone `filters` wait behind a button, which counts the `filtersOn`.
export default function AdminList({ list, columns, search, filters, filtersOn = 0, renderActions, emptyTitle, filtered = false, label }) {
	const theme = useTheme();
	const phone = useMediaQuery(theme.breakpoints.down("md"));
	// Beside the menu a table only fits a wide window.
	const rows = useMediaQuery(theme.breakpoints.down("lg"));
	const [showFilters, setShowFilters] = useState(false);
	const { items, total, loaded, stale, page, setPage, loading, error, reload } = list;
	const pages = Math.ceil(total / PAGE_SIZE);
	const primary = columns.find((c) => c.primary) || columns[0];

	let body;
	if (!loaded) {
		body = error ? null : (
			<Box sx={{ p: 2 }} role="status" aria-label="Loading">
				{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} height={44} />)}
			</Box>
		);
	} else if (items.length === 0) {
		body = (
			<EmptyState
				compact
				bordered={false}
				type="no-results"
				title={filtered ? "No matches" : emptyTitle}
				description={filtered ? "Try a different search or filter." : "Nothing here yet."}
			/>
		);
	} else if (rows) {
		body = (
			<Box component="ul" aria-label={label} sx={{ listStyle: "none", m: 0, p: 0 }}>
				{items.map((row) => (
					<Box
						component="li"
						key={row._id}
						sx={{ display: "flex", alignItems: "center", gap: 1, px: 2, py: 1.5, minHeight: 64, borderBottom: 1, borderColor: "divider" }}
					>
						<Box sx={{ flex: 1, minWidth: 0 }}>
							<Box sx={{ fontSize: 16, fontWeight: 500, overflowWrap: "anywhere" }}>{primary.render(row)}</Box>
							{columns.filter((c) => c !== primary).map((c) => (
								<Box key={c.key} sx={{ fontSize: 14, color: "text.secondary", overflowWrap: "anywhere" }}>{(c.renderRow || c.render)(row)}</Box>
							))}
						</Box>
						{renderActions && <Box sx={{ display: "flex", flexWrap: "wrap", justifyContent: "flex-end", gap: 1 }}>{renderActions(row)}</Box>}
					</Box>
				))}
			</Box>
		);
	} else {
		body = (
			<TableContainer>
				<Table size="small" aria-label={label} sx={{ fontVariantNumeric: "tabular-nums" }}>
					<TableHead>
						<TableRow>
							{columns.map((c) => <TableCell key={c.key} sx={{ width: c.width }}>{c.label}</TableCell>)}
							{renderActions && <TableCell align="right">Actions</TableCell>}
						</TableRow>
					</TableHead>
					<TableBody>
						{items.map((row) => (
							<TableRow key={row._id} hover>
								{columns.map((c) => <TableCell key={c.key} sx={{ overflowWrap: "anywhere" }}>{c.render(row)}</TableCell>)}
								{renderActions && <TableCell align="right" sx={{ whiteSpace: "nowrap" }}>{renderActions(row)}</TableCell>}
							</TableRow>
						))}
					</TableBody>
				</Table>
			</TableContainer>
		);
	}

	return (
		<>
			<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 1.5, mb: 2, "& .MuiChip-clickable": { minHeight: { xs: 44, md: 32 } } }}>
				{search}
				{filters && phone && (
					<Badge badgeContent={filtersOn} color="primary">
						<Button variant="outlined" color="inherit" startIcon={<TuneIcon />} aria-expanded={showFilters} aria-label={filtersOn ? `Filters, ${filtersOn} on` : "Filters"} onClick={() => setShowFilters((on) => !on)} sx={{ minHeight: 44 }}>
							Filters
						</Button>
					</Badge>
				)}
				{(!phone || showFilters) && filters}
			</Box>
			{error && (
				<Alert severity="error" sx={{ mb: 2 }} action={<Button color="inherit" size="small" onClick={reload}>Try again</Button>}>
					{error}
				</Alert>
			)}
			{body && (
				<Card sx={{ mx: { xs: -2, sm: -3, md: 0 }, borderRadius: { xs: 0, md: 1 }, position: "relative" }}>
					{loading && loaded && <LinearProgress aria-label="Loading" sx={{ position: "absolute", top: 0, left: 0, right: 0 }} />}
					{/* While the next page or filter loads, the old rows are dimmed and can't be acted on. */}
					<Box inert={stale} sx={stale ? { opacity: 0.5 } : undefined}>{body}</Box>
				</Card>
			)}
			{loaded && total > 0 && (
				<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 1.5, mt: 2 }}>
					<Typography variant="body2" color="text.secondary" aria-live="polite">
						{(page - 1) * PAGE_SIZE + 1}–{Math.min(page * PAGE_SIZE, total)} of {total}
					</Typography>
					{pages > 1 && (
						<Pagination
							count={pages}
							page={page}
							siblingCount={phone ? 0 : 1}
							size={phone ? "large" : "medium"}
							onChange={(_, next) => {
								setPage(next);
								window.scrollTo?.(0, 0);
							}}
						/>
					)}
				</Box>
			)}
		</>
	);
}
