import {
	Dialog,
	DialogTitle,
	DialogContent,
	DialogActions,
	Button,
	Typography,
} from "@mui/material";

export default function ConfirmDeleteDialog({
	open,
	onClose,
	onConfirm,
	itemName = "item",
}) {
	return (
		<Dialog
			open={open}
			onClose={onClose}
			disableRestoreFocus
			maxWidth="xs"
			fullWidth
			aria-labelledby="confirm-delete-dialog-title"
			aria-describedby="confirm-delete-dialog-desc"
		>
			<DialogTitle id="confirm-delete-dialog-title">
				Confirm Deletion
			</DialogTitle>
			<DialogContent>
				<Typography id="confirm-delete-dialog-desc" variant="body2" color="text.secondary">
					Are you sure you want to permanently delete this {itemName}? This action cannot be undone.
				</Typography>
			</DialogContent>
			<DialogActions>
				<Button onClick={onClose} color="inherit">
					Cancel
				</Button>
				<Button onClick={onConfirm} variant="contained" color="error">
					Delete
				</Button>
			</DialogActions>
		</Dialog>
	);
}
