import { TextField } from "@mui/material";

// A date filter for an admin list; `onChange` gets "2026-12-08" or "".
export default function DateField({ label, value, onChange }) {
	return (
		<TextField
			type="date"
			size="small"
			label={label}
			value={value}
			onChange={(e) => onChange(e.target.value)}
			slotProps={{ inputLabel: { shrink: true } }}
			sx={{ flex: { xs: "1 1 150px", md: "0 0 160px" }, "& input": { fontSize: { xs: 16, md: 14 } } }}
		/>
	);
}
