import {
	Box,
	Button,
	Dialog,
	DialogActions,
	DialogContent,
	Grid,
	IconButton,
	TextField,
	Typography,
	useMediaQuery,
	useTheme,
} from "@mui/material";
import CloseOutlinedIcon from "@mui/icons-material/CloseOutlined";

const inputFontSx = { "& input": { fontSize: { xs: 16, md: 14 } } };
const textareaFontSx = { "& textarea": { fontSize: { xs: 16, md: 14 } } };

export default function ManualTournamentDialog({
	open,
	form,
	setForm,
	submitting,
	onClose,
	onSubmit,
}) {
	const theme = useTheme();
	const phone = useMediaQuery(theme.breakpoints.down("md"));

	const updateField = (field) => (event) => {
		const { value } = event.target;
		setForm((prev) => ({ ...prev, [field]: value }));
	};

	return (
		<Dialog
			open={open}
			onClose={onClose}
			disableRestoreFocus
			maxWidth="md"
			fullWidth
			fullScreen={phone}
			aria-labelledby="manual-entry-dialog-title"
			slotProps={
				phone
					? { paper: { sx: { borderRadius: 0 } } }
					: { paper: { sx: { maxHeight: "90vh", display: "flex", flexDirection: "column" } } }
			}
		>
			<Box
				sx={{
					display: "flex",
					justifyContent: "space-between",
					alignItems: "center",
					gap: 1.5,
					pl: { xs: 2, md: 3 },
					pr: 1.5,
					pb: 1.5,
					pt: phone ? "calc(8px + env(safe-area-inset-top))" : 2,
					borderBottom: 1,
					borderColor: "divider",
				}}
			>
				<Typography id="manual-entry-dialog-title" variant="h6" component="h2">
					Add a tournament
				</Typography>
				<IconButton
					aria-label="Close"
					onClick={onClose}
					disabled={submitting}
					sx={{ width: 44, height: 44, flexShrink: 0 }}
				>
					<CloseOutlinedIcon fontSize="small" />
				</IconButton>
			</Box>

			<DialogContent
				dividers
				sx={{ flexGrow: 1, overflowY: "auto", overscrollBehavior: "contain" }}
			>
				<Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
					Publish a tournament straight to the public tournament list.
				</Typography>

				<TextField
					label="Tournament name"
					required
					fullWidth
					size="small"
					margin="normal"
					value={form.tournamentName}
					onChange={updateField("tournamentName")}
					sx={inputFontSx}
				/>

				<Grid container spacing={2} sx={{ mt: 0.5 }}>
					<Grid size={{ xs: 12, sm: 6 }}>
						<TextField
							label="Start date"
							type="date"
							fullWidth
							size="small"
							slotProps={{ inputLabel: { shrink: true } }}
							value={form.startDate}
							onChange={updateField("startDate")}
							sx={inputFontSx}
						/>
					</Grid>
					<Grid size={{ xs: 12, sm: 6 }}>
						<TextField
							label="End date"
							type="date"
							fullWidth
							size="small"
							slotProps={{ inputLabel: { shrink: true } }}
							value={form.endDate}
							onChange={updateField("endDate")}
							sx={inputFontSx}
						/>
					</Grid>
				</Grid>

				<Grid container spacing={2} sx={{ mt: 0.5 }}>
					<Grid size={{ xs: 12, sm: 6 }}>
						<TextField
							label="Location"
							fullWidth
							size="small"
							value={form.eventLocation}
							onChange={updateField("eventLocation")}
							sx={inputFontSx}
						/>
					</Grid>
					<Grid size={{ xs: 12, sm: 6 }}>
						<TextField
							label="Entry fee"
							placeholder="e.g. $25/event"
							fullWidth
							size="small"
							value={form.entryFee}
							onChange={updateField("entryFee")}
							sx={inputFontSx}
						/>
					</Grid>
				</Grid>

				<TextField
					label="Registration link"
					fullWidth
					size="small"
					margin="normal"
					value={form.registrationUrl}
					onChange={updateField("registrationUrl")}
					sx={inputFontSx}
				/>

				<TextField
					label="Registration deadline"
					type="date"
					fullWidth
					size="small"
					margin="normal"
					slotProps={{ inputLabel: { shrink: true } }}
					value={form.registrationDeadline}
					onChange={updateField("registrationDeadline")}
					sx={inputFontSx}
				/>

				<TextField
					label="Flyer image link"
					placeholder="https://..."
					fullWidth
					size="small"
					margin="normal"
					value={form.flyerImageUrl}
					onChange={updateField("flyerImageUrl")}
					sx={inputFontSx}
				/>

				<TextField
					label="Skill levels (comma separated)"
					placeholder="e.g. Open, Intermediate, Beginner"
					fullWidth
					size="small"
					margin="normal"
					value={form.skillLevels}
					onChange={updateField("skillLevels")}
					sx={inputFontSx}
				/>

				<TextField
					label="Description or notes"
					multiline
					rows={3}
					fullWidth
					size="small"
					margin="normal"
					value={form.originalCaption}
					onChange={updateField("originalCaption")}
					sx={textareaFontSx}
				/>
			</DialogContent>

			<DialogActions
				sx={{
					gap: 1,
					px: { xs: 2, md: 3 },
					pt: 1.5,
					pb: phone ? "calc(12px + env(safe-area-inset-bottom))" : 1.5,
					borderTop: 1,
					borderColor: "divider",
				}}
			>
				<Button
					onClick={onClose}
					disabled={submitting}
					sx={{ minHeight: { xs: 44, md: 40 } }}
				>
					Cancel
				</Button>
				<Button
					variant="contained"
					color="primary"
					onClick={onSubmit}
					disabled={submitting}
					sx={{ minHeight: { xs: 44, md: 40 } }}
				>
					{submitting ? "Publishing…" : "Publish tournament"}
				</Button>
			</DialogActions>
		</Dialog>
	);
}
