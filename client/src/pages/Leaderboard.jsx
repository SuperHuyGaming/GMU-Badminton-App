import React, { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router-dom";
import {
	Typography,
	Box,
	Card,
	Tabs,
	Tab,
	Avatar,
	Table,
	TableBody,
	TableCell,
	TableContainer,
	TableHead,
	TableRow,
	Chip,
	TextField,
	Select,
	MenuItem,
	InputLabel,
	FormControl,
	InputAdornment,
	Button,
	Skeleton,
} from "@mui/material";
import { useQuery } from "@tanstack/react-query";
import { TableVirtuoso } from "react-virtuoso";
import PageHeader from "../components/layout/PageHeader";
import EmptyState from "../components/EmptyState";
import apiFetch from "../utils/api";
import { getOptimizedAvatar } from "../utils/image";

const VirtuosoScroller = React.forwardRef(function VirtuosoScroller(props, ref) {
	return <TableContainer {...props} ref={ref} sx={{ overflowX: "auto", ...props.sx }} />;
});

const VirtuosoTableBody = React.forwardRef(function VirtuosoTableBody(props, ref) {
	return <TableBody {...props} ref={ref} />;
});

const tableComponents = {
	Scroller: VirtuosoScroller,
	Table: (props) => (
		<Table
			{...props}
			size="small"
			aria-label="leaderboard table"
			sx={{ minWidth: 320, borderCollapse: "separate" }}
		/>
	),
	TableHead,
	TableRow: (props) => <TableRow {...props} hover />,
	TableBody: VirtuosoTableBody,
};

const Leaderboard = () => {
	const navigate = useNavigate();
	const [tab, setTab] = useState("singles");
	const [search, setSearch] = useState("");
	const [university, setUniversity] = useState("");
	const [skillLevel, setSkillLevel] = useState("");
	const [minMatches, setMinMatches] = useState("");

	const searchInputRef = useRef(null);
	const [isFocused, setIsFocused] = useState(false);

	const hasActiveFilters = Boolean(search || university || skillLevel || minMatches);

	const handleClearFilters = () => {
		setSearch("");
		setUniversity("");
		setSkillLevel("");
		setMinMatches("");
	};

	useEffect(() => {
		const handleGlobalKeyDown = (e) => {
			const targetTag = e.target?.tagName;
			const activeTag = document.activeElement?.tagName;
			const isEditing =
				["INPUT", "TEXTAREA", "SELECT"].includes(targetTag) ||
				["INPUT", "TEXTAREA", "SELECT"].includes(activeTag) ||
				e.target?.isContentEditable ||
				document.activeElement?.isContentEditable;

			if (isEditing) return;

			const isSlash = e.key === "/" && !e.ctrlKey && !e.metaKey && !e.altKey;
			const isK = (e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K");

			if (isSlash || isK) {
				e.preventDefault();
				e.stopPropagation();
				if (typeof e.stopImmediatePropagation === "function") {
					e.stopImmediatePropagation();
				}
				searchInputRef.current?.focus();
			}
		};

		window.addEventListener("keydown", handleGlobalKeyDown, true);
		return () => window.removeEventListener("keydown", handleGlobalKeyDown, true);
	}, []);

	const { data: users = [], isLoading: loading } = useQuery({
		queryKey: ["leaderboard", tab, search, university, skillLevel, minMatches],
		queryFn: async () => {
			const params = new URLSearchParams({ type: tab });
			if (search) params.append("search", search);
			if (university) params.append("university", university);
			if (skillLevel) params.append("skillLevel", skillLevel);
			if (minMatches) params.append("minMatches", minMatches);

			const res = await apiFetch(`/api/matches/leaderboard?${params.toString()}`);
			return res.json();
		},
	});

	const tableHeight = Math.min(Math.max(users.length * 64 + 48, 200), 640);

	return (
		<Box>
			<PageHeader
				title="Leaderboard"
				subtitle="Elo ratings for singles and doubles. Ratings update after each reported match."
			/>

			<Box
				sx={{
					display: "flex",
					flexWrap: "wrap",
					gap: 1.5,
					mb: 2,
					alignItems: "center",
				}}
			>
				<TextField
					size="small"
					label="Search Player"
					variant="outlined"
					value={search}
					onChange={(e) => setSearch(e.target.value)}
					inputRef={searchInputRef}
					onFocus={() => setIsFocused(true)}
					onBlur={() => setIsFocused(false)}
					sx={{ flex: { xs: "1 1 100%", sm: "1 1 220px" }, minWidth: 0 }}
					slotProps={{
						htmlInput: {
							"data-page-search": "true",
						},
						input: {
							inputProps: {
								"data-page-search": "true",
							},
							endAdornment:
								!isFocused && !search ? (
									<InputAdornment position="end">
										<Typography
											variant="caption"
											sx={{
												bgcolor: "action.hover",
												border: 1,
												borderColor: "divider",
												px: 0.75,
												py: 0.25,
												borderRadius: 1,
												color: "text.secondary",
												fontWeight: 600,
												display: { xs: "none", sm: "inline-flex" },
												pointerEvents: "none",
											}}
										>
											/
										</Typography>
									</InputAdornment>
								) : null,
						},
					}}
				/>

				<FormControl
					size="small"
					sx={{ flex: { xs: "1 1 100%", sm: "0 1 184px" }, minWidth: 140 }}
				>
					<InputLabel id="leaderboard-university-label">University</InputLabel>
					<Select
						labelId="leaderboard-university-label"
						id="leaderboard-university-select"
						value={university}
						label="University"
						onChange={(e) => setUniversity(e.target.value)}
					>
						<MenuItem value="">
							<em>Any University</em>
						</MenuItem>
						<MenuItem value="George Mason University">George Mason University</MenuItem>
						<MenuItem value="Virginia Tech">Virginia Tech</MenuItem>
						<MenuItem value="UVA">UVA</MenuItem>
						<MenuItem value="VCU">VCU</MenuItem>
						<MenuItem value="Other">Other</MenuItem>
					</Select>
				</FormControl>

				<FormControl
					size="small"
					sx={{ flex: { xs: "1 1 140px", sm: "0 1 168px" }, minWidth: 132 }}
				>
					<InputLabel id="leaderboard-skill-label">Skill Level</InputLabel>
					<Select
						labelId="leaderboard-skill-label"
						id="leaderboard-skill-select"
						value={skillLevel}
						label="Skill Level"
						onChange={(e) => setSkillLevel(e.target.value)}
					>
						<MenuItem value="">
							<em>Any Skill</em>
						</MenuItem>
						<MenuItem value="A Level">A Level (Advanced)</MenuItem>
						<MenuItem value="B Level">B Level (High Intermediate)</MenuItem>
						<MenuItem value="C Level">C Level (Intermediate)</MenuItem>
						<MenuItem value="D Level">D Level (Beginner)</MenuItem>
					</Select>
				</FormControl>

				<FormControl
					size="small"
					sx={{ flex: { xs: "1 1 130px", sm: "0 1 148px" }, minWidth: 124 }}
				>
					<InputLabel id="leaderboard-minmatches-label">Min Matches</InputLabel>
					<Select
						labelId="leaderboard-minmatches-label"
						id="leaderboard-minmatches-select"
						value={minMatches}
						label="Min Matches"
						onChange={(e) => setMinMatches(e.target.value)}
					>
						<MenuItem value="">
							<em>Any</em>
						</MenuItem>
						<MenuItem value="5">5+ Matches</MenuItem>
						<MenuItem value="10">10+ Matches</MenuItem>
						<MenuItem value="25">25+ Matches</MenuItem>
					</Select>
				</FormControl>

				{hasActiveFilters && (
					<Button
						size="small"
						variant="text"
						onClick={handleClearFilters}
						sx={{ minHeight: 40, whiteSpace: "nowrap" }}
					>
						Clear filters
					</Button>
				)}
			</Box>

			<Card sx={{ overflow: "hidden" }}>
				<Tabs
					value={tab}
					onChange={(_, v) => setTab(v)}
					aria-label="Leaderboard match format tabs"
					sx={{ borderBottom: 1, borderColor: "divider", px: 1 }}
				>
					<Tab label="Singles (1v1)" value="singles" />
					<Tab label="Doubles (2v2)" value="doubles" />
				</Tabs>

				{loading ? (
					<TableContainer sx={{ overflowX: "auto" }}>
						<Table size="small" aria-label="leaderboard loading">
							<TableHead>
								<TableRow>
									<TableCell align="center" sx={{ width: 64 }}>
										Rank
									</TableCell>
									<TableCell>Player</TableCell>
									<TableCell sx={{ display: { xs: "none", sm: "table-cell" } }}>
										Level
									</TableCell>
									<TableCell align="right">Elo</TableCell>
								</TableRow>
							</TableHead>
							<TableBody>
								{Array.from({ length: 8 }).map((_, idx) => (
									<TableRow key={idx}>
										<TableCell align="center">
											<Skeleton variant="text" width={24} sx={{ mx: "auto" }} />
										</TableCell>
										<TableCell>
											<Box sx={{ display: "flex", alignItems: "center", gap: 1.5 }}>
												<Skeleton variant="circular" width={32} height={32} />
												<Box sx={{ minWidth: 0, flex: 1 }}>
													<Skeleton variant="text" width="45%" height={20} />
													<Skeleton variant="text" width="30%" height={16} />
												</Box>
											</Box>
										</TableCell>
										<TableCell sx={{ display: { xs: "none", sm: "table-cell" } }}>
											<Skeleton variant="rounded" width={72} height={24} />
										</TableCell>
										<TableCell align="right">
											<Skeleton variant="text" width={48} sx={{ ml: "auto" }} />
										</TableCell>
									</TableRow>
								))}
							</TableBody>
						</Table>
					</TableContainer>
				) : users.length === 0 ? (
					<EmptyState
						type="no-players"
						bordered={false}
						title="No players found"
						description={
							hasActiveFilters
								? "Try clearing or adjusting your filters."
								: "Ratings appear here after players complete matches."
						}
						actionLabel={hasActiveFilters ? "Clear filters" : undefined}
						onAction={hasActiveFilters ? handleClearFilters : undefined}
					/>
				) : (
					<TableVirtuoso
						style={{ height: tableHeight }}
						data={users}
						components={tableComponents}
						fixedHeaderContent={() => (
							<TableRow>
								<TableCell align="center" sx={{ width: 64 }}>
									Rank
								</TableCell>
								<TableCell>Player</TableCell>
								<TableCell sx={{ display: { xs: "none", sm: "table-cell" } }}>
									Level
								</TableCell>
								<TableCell align="right">Elo</TableCell>
							</TableRow>
						)}
						itemContent={(index, user) => {
							if (!user) return null;
							const elo = tab === "singles" ? user.singlesElo : user.doublesElo;
							const rd = tab === "singles" ? user.singlesRd : user.doublesRd;
							const isTopThree = index < 3;

							return (
								<React.Fragment>
									<TableCell align="center" sx={{ width: 64 }}>
										<Typography
											variant="body2"
											sx={{
												fontWeight: isTopThree ? 700 : 600,
												color: isTopThree ? "secondary.main" : "text.secondary",
												fontVariantNumeric: "tabular-nums",
											}}
										>
											#{index + 1}
										</Typography>
									</TableCell>
									<TableCell
										sx={{
											cursor: "pointer",
											"&:focus-visible": {
												outline: "2px solid",
												outlineColor: "primary.main",
												outlineOffset: "-2px",
											},
										}}
										onClick={() => navigate(`/profile/${user._id}`)}
										onKeyDown={(e) => {
											if (e.key === "Enter" || e.key === " ") {
												e.preventDefault();
												navigate(`/profile/${user._id}`);
											}
										}}
										tabIndex={0}
										role="link"
										aria-label={`View profile of ${user.name}`}
									>
										<Box sx={{ display: "flex", alignItems: "center", gap: 1.5, minWidth: 0 }}>
											<Avatar
												src={getOptimizedAvatar(user.profilePic, 32)}
												sx={{ width: 32, height: 32, fontSize: "0.875rem", flexShrink: 0 }}
												alt={`${user.name}'s avatar`}
											>
												{(user.name || "?")[0]}
											</Avatar>
											<Box sx={{ minWidth: 0 }}>
												<Typography
													variant="body2"
													noWrap
													sx={{
														fontWeight: 600,
														color: "text.primary",
														"&:hover": { textDecoration: "underline" },
													}}
												>
													{user.name}
												</Typography>
												{user.university && (
													<Typography
														variant="caption"
														color="text.secondary"
														noWrap
														sx={{ display: "block" }}
													>
														{user.university}
													</Typography>
												)}
											</Box>
										</Box>
									</TableCell>
									<TableCell sx={{ display: { xs: "none", sm: "table-cell" } }}>
										<Chip
											label={user.skillLevel || "Unrated"}
											size="small"
											variant="outlined"
										/>
									</TableCell>
									<TableCell align="right" sx={{ whiteSpace: "nowrap" }}>
										<Typography
											variant="subtitle2"
											sx={{
												fontWeight: 700,
												color: "primary.main",
												fontVariantNumeric: "tabular-nums",
											}}
										>
											{elo}
										</Typography>
										{rd !== undefined && (
											<Typography
												variant="caption"
												color="text.secondary"
												sx={{
													display: "block",
													fontVariantNumeric: "tabular-nums",
												}}
											>
												±{Math.round(rd)}
												{rd > 110 ? " · Provisional" : ""}
											</Typography>
										)}
									</TableCell>
								</React.Fragment>
							);
						}}
					/>
				)}
			</Card>
		</Box>
	);
};

export default Leaderboard;
