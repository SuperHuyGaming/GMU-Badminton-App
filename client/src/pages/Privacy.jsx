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
		data: "Visit counts (a scrambled random ID for your browser plus first and last visit times, no name or IP address)",
		source: "Your browser, stored in our database",
		why: "To see how many people use the app; seen only by club admins",
	},
];

export default function Privacy() {
	return (
		<Box
			component="article"
			sx={{
				maxWidth: 820,
				mx: "auto",
				pt: { xs: 2, md: 4 },
				pb: { xs: "calc(24px + env(safe-area-inset-bottom))", md: 4 },
				minWidth: 0,
			}}
		>
			<Typography variant="h1" sx={{ mb: 1 }}>
				Privacy
			</Typography>
			<Typography variant="body1" color="text.secondary" sx={{ mb: 4 }}>
				We collect only what runs the club app, never sell it, and you can delete your account yourself at any time.
			</Typography>

			<Typography variant="h2" sx={{ mb: 2, fontSize: { xs: "1.25rem", md: "1.5rem" } }}>
				What we keep and why
			</Typography>

			<TableContainer
				component={Paper}
				variant="outlined"
				sx={{
					mb: 4,
					mx: { xs: -2, sm: 0 },
					width: { xs: "calc(100% + 32px)", sm: "100%" },
					borderRadius: { xs: 0, sm: undefined },
					borderLeft: { xs: 0, sm: undefined },
					borderRight: { xs: 0, sm: undefined },
					overflowX: "auto",
					WebkitOverflowScrolling: "touch",
				}}
			>
				<Table aria-label="What data we keep and why" size="small" sx={{ minWidth: { xs: 520, sm: 0 } }}>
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
						Private messages are stored encrypted. Club admins can read a conversation when they need to, for
						example after a report. They must give a reason, and each time is recorded with who looked and when.
					</Typography>
				</ListItem>
				<ListItem>
					<Typography variant="body1">
						Data is stored with MongoDB Atlas, Cloudinary and PostHog.
					</Typography>
				</ListItem>
				<ListItem>
					<Typography variant="body1">
						To delete your account, sign in and go to Profile, then Edit profile, then Data &amp; Privacy, then
						Delete account. It removes your profile, posts, comments, listings and friend connections right away.
						Messages you sent stay with the people you sent them to, shown as from an unavailable account. The same
						page lets you download a copy of your data first.
					</Typography>
				</ListItem>
				<ListItem>
					<Typography variant="body1">
						Questions about your data:{" "}
						<Link
							href="mailto:bentruong.swe@gmail.com"
							sx={{
								py: 1,
								overflowWrap: "anywhere",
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
