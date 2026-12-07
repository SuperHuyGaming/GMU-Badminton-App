import {
	Box,
	Link,
	List,
	ListItem,
	Paper,
	Table,
	TableBody,
	TableCell,
	TableContainer,
	TableHead,
	TableRow,
	Typography,
} from "@mui/material";

const DATA_ROWS = [
	{
		data: "Name, email address, profile photo and Google account ID",
		source: 'From Google, only if you choose "Continue with Google"',
		why: "To create your account, sign you in, and show your name and photo",
	},
	{
		data: "Password (scrambled, never readable)",
		source: "From you, if you sign up with email or set one",
		why: "To sign you in",
	},
	{
		data: "Profile details (level, play style, bio, school)",
		source: "From you",
		why: "To help members find partners",
	},
	{
		data: "Posts, comments, messages, friends",
		source: "From you",
		why: "To run the community features",
	},
	{
		data: "Photos you upload",
		source: "From you, stored with Cloudinary",
		why: "To show them on your profile and posts",
	},
	{
		data: "Usage analytics (pages visited, buttons used)",
		source: "Your browser, via PostHog",
		why: "To see which features help and fix problems",
	},
	{
		data: "Visit counts",
		source: "Your browser",
		why: "The visitor counter on the home page",
	},
];

export default function Privacy() {
	return (
		<Box
			component="article"
			sx={{
				maxWidth: 820,
				mx: "auto",
				py: { xs: 2, md: 4 },
				minWidth: 0,
			}}
		>
			<Typography variant="h1" sx={{ mb: 1 }}>
				Privacy
			</Typography>
			<Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>
				We collect only what runs the club app, never sell it, and you can ask us to delete it.
			</Typography>

			<Typography variant="h2" sx={{ mb: 2, fontSize: { xs: "1.25rem", md: "1.5rem" } }}>
				What we keep and why
			</Typography>

			<TableContainer
				component={Paper}
				variant="outlined"
				sx={{
					mb: 4,
					width: "100%",
					overflowX: "auto",
				}}
			>
				<Table aria-label="What data we keep and why" size="small">
					<TableHead>
						<TableRow>
							<TableCell scope="col" sx={{ width: "34%" }}>
								Data
							</TableCell>
							<TableCell scope="col" sx={{ width: "33%" }}>
								Where it comes from
							</TableCell>
							<TableCell scope="col" sx={{ width: "33%" }}>
								Why
							</TableCell>
						</TableRow>
					</TableHead>
					<TableBody>
						{DATA_ROWS.map((row) => (
							<TableRow key={row.data} sx={{ "&:last-child td": { borderBottom: 0 } }}>
								<TableCell
									component="th"
									scope="row"
									sx={{ fontWeight: 600, verticalAlign: "top", wordBreak: "break-word" }}
								>
									{row.data}
								</TableCell>
								<TableCell sx={{ verticalAlign: "top", wordBreak: "break-word" }}>
									{row.source}
								</TableCell>
								<TableCell sx={{ verticalAlign: "top", wordBreak: "break-word" }}>
									{row.why}
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</TableContainer>

			<Typography variant="h2" sx={{ mb: 1.5, fontSize: { xs: "1.25rem", md: "1.5rem" } }}>
				How your data is handled
			</Typography>

			<List
				sx={{
					listStyleType: "disc",
					pl: 3,
					mb: 4,
					"& .MuiListItem-root": {
						display: "list-item",
						px: 0,
						py: 0.75,
					},
				}}
			>
				<ListItem>
					<Typography variant="body1">
						Nothing is sold or used for advertising.
					</Typography>
				</ListItem>
				<ListItem>
					<Typography variant="body1">
						Google shares only the items above. We never see your Google password and cannot read your Gmail, contacts or Drive.
					</Typography>
				</ListItem>
				<ListItem>
					<Typography variant="body1">
						Data is stored with MongoDB Atlas, Cloudinary and PostHog.
					</Typography>
				</ListItem>
				<ListItem>
					<Typography variant="body1">
						To delete your account or get a copy of your data, email{" "}
						<Link
							href="mailto:bentruong.swe@gmail.com"
							sx={{
								display: "inline-flex",
								alignItems: "center",
								minHeight: 44,
								wordBreak: "break-word",
							}}
						>
							bentruong.swe@gmail.com
						</Link>
						.
					</Typography>
				</ListItem>
				<ListItem>
					<Typography variant="body1">
						You can remove the app&apos;s access any time from your Google Account&apos;s security settings.
					</Typography>
				</ListItem>
			</List>

			<Typography variant="body2" color="text.secondary">
				Last updated: December 2026
			</Typography>
		</Box>
	);
}
