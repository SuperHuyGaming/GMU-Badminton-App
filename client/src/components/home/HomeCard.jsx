import { Box, Card, CardContent, Typography } from "@mui/material";

// A section of the home page: a card, which fills the width of a phone.
export default function HomeCard({ id, title, action, sx, children }) {
	return (
		<Card
			component="section"
			aria-labelledby={id}
			sx={{
				minWidth: 0,
				mx: { xs: -2, sm: 0 },
				borderRadius: { xs: 0, sm: undefined },
				borderLeft: { xs: 0, sm: undefined },
				borderRight: { xs: 0, sm: undefined },
				...sx,
			}}
		>
			<CardContent>
				<Box sx={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 1, minHeight: { xs: 44, md: 36 }, mb: 1 }}>
					<Typography variant="h6" component="h2" id={id}>
						{title}
					</Typography>
					{action}
				</Box>
				{children}
			</CardContent>
		</Card>
	);
}
