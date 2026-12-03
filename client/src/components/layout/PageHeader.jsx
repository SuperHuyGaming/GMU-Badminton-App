import { Box, Typography } from "@mui/material";

// The one page header: left-aligned title, optional one-line subtitle, actions on the right
// (they wrap under the title on phones). `children` renders under it (tabs, filter bars).
export default function PageHeader({ title, subtitle, actions, children, titleId, sx }) {
	return (
		<Box component="header" sx={{ mb: 3, ...sx }}>
			<Box sx={{ display: "flex", flexWrap: "wrap", alignItems: "flex-end", justifyContent: "space-between", gap: 2 }}>
				<Box sx={{ minWidth: 0, flex: "1 1 280px" }}>
					<Typography variant="h1" id={titleId}>
						{title}
					</Typography>
					{subtitle && (
						<Typography variant="body2" color="text.secondary" sx={{ mt: 0.5, maxWidth: 640 }}>
							{subtitle}
						</Typography>
					)}
				</Box>
				{actions && <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1, alignItems: "center" }}>{actions}</Box>}
			</Box>
			{children && <Box sx={{ mt: 2 }}>{children}</Box>}
		</Box>
	);
}
