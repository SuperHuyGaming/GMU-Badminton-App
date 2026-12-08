import { TextField } from "@mui/material";

// A pick-one filter for an admin list; `options` are [value, label].
export default function SelectField({ label, value, onChange, options }) {
	return (
		<TextField
			select
			size="small"
			label={label}
			value={value}
			onChange={(e) => onChange(e.target.value)}
			slotProps={{ select: { native: true }, inputLabel: { shrink: true } }}
			sx={{ flex: { xs: "1 1 150px", md: "0 0 160px" }, "& select": { fontSize: { xs: 16, md: 14 } } }}
		>
			{options.map(([id, text]) => <option key={id} value={id}>{text}</option>)}
		</TextField>
	);
}
