// client/src/components/layout/BackButton.jsx
// "Back" at the top of a detail screen on a computer. Phones use the back arrow in the top bar.
import { Button } from "@mui/material";
import ArrowBackIcon from "@mui/icons-material/ArrowBack";
import { useGoBack } from "../../utils/goBack";

export default function BackButton({ fallback, label = "Back", sx }) {
	const goBack = useGoBack(fallback);
	return (
		<Button
			onClick={goBack}
			startIcon={<ArrowBackIcon />}
			color="inherit"
			sx={{ display: { xs: "none", md: "inline-flex" }, minHeight: 40, ml: -1, mb: 1, color: "text.secondary", ...sx }}
		>
			{label}
		</Button>
	);
}
