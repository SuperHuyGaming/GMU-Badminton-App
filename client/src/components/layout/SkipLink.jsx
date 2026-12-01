import { Box } from "@mui/material";

// First focusable element on every page: lets keyboard users jump past the app bar and nav.
// Hidden until it receives focus.
export default function SkipLink({ targetId = "main-content" }) {
	return (
		<Box
			component="a"
			href={`#${targetId}`}
			onClick={(e) => {
				const target = document.getElementById(targetId);
				if (!target) return;
				e.preventDefault();
				target.setAttribute("tabindex", "-1");
				target.focus();
			}}
			sx={{
				position: "fixed",
				top: 8,
				left: 8,
				zIndex: (t) => t.zIndex.tooltip + 1,
				px: 2,
				py: 1,
				borderRadius: 1,
				bgcolor: "primary.main",
				color: "primary.contrastText",
				fontWeight: 600,
				fontSize: "0.875rem",
				textDecoration: "none",
				transform: "translateY(-150%)",
				"&:focus": { transform: "translateY(0)" },
			}}
		>
			Skip to main content
		</Box>
	);
}
