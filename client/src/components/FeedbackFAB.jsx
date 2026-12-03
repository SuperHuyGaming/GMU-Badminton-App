// client/src/components/FeedbackFAB.jsx
import { Fab, Tooltip, Box, Badge } from "@mui/material";
import BugReportOutlinedIcon from "@mui/icons-material/BugReportOutlined";
import { useFeedback } from "../context/FeedbackContext";
import { aboveBottomNav } from '../theme';

// hideOnSmallScreens: hide below the md breakpoint (used on /messages, where the chat input
// runs along the bottom of the screen and the FAB covered it).
export default function FeedbackFAB({ hideOnSmallScreens = false } = {}) {
	const { isOpen, isMinimized, draft, openFeedbackModal, maximizeFeedbackModal } = useFeedback();

	// When modal is open (expanded or minimized), hide FAB so it doesn't overlap or double-mount
	if (isOpen) {
		return null;
	}

	const handleClick = () => {
		if (isOpen && isMinimized) {
			maximizeFeedbackModal();
		} else {
			openFeedbackModal({ type: "bug" });
		}
	};

	const hasDraft = Boolean(draft && (draft.title || draft.description || (draft.images && draft.images.length > 0)));

	return (
		<Box
			data-testid="feedback-fab-container"
			sx={{
				display: hideOnSmallScreens ? { xs: "none", md: "block" } : "block",
				position: "fixed",
				bottom: { xs: aboveBottomNav(24), md: 24 },
				right: { xs: 72, sm: 80 },
				zIndex: 1050,
			}}
		>
			<Tooltip title={hasDraft ? "Resume Bug Report Draft" : "Feedback & Bug Report"} placement="left">
				<Badge
					color="secondary"
					variant="dot"
					invisible={!hasDraft}
					sx={{ "& .MuiBadge-badge": { bgcolor: "error.main", width: 10, height: 10, borderRadius: "50%", border: 2, borderColor: "background.paper" } }}
				>
					<Fab
						size="small"
						aria-label={hasDraft ? "Resume Bug Report Draft" : "Submit Feedback or Report Bug"}
						onClick={handleClick}
						sx={{
							width: 40,
							height: 40,
							bgcolor: "background.paper",
							color: "text.secondary",
							border: 1,
							borderColor: "divider",
							boxShadow: 3,
							"&:hover": { bgcolor: "background.paper", color: "text.primary", boxShadow: 4 },
						}}
					>
						<BugReportOutlinedIcon fontSize="small" />
					</Fab>
				</Badge>
			</Tooltip>
		</Box>
	);
}
