import { useEffect, useState } from "react";
import { Autocomplete, TextField } from "@mui/material";
import apiFetch from "../../utils/api";

// Finds one member by name or email; `onChange` gets { _id, name, email } or null.
export default function PersonPicker({ label, value, onChange, not }) {
	const [text, setText] = useState("");
	const [open, setOpen] = useState(false);
	const [found, setFound] = useState({ text: null, people: [], failed: false });
	// Once someone is picked the box holds their name; show everyone again if it is reopened.
	const q = value && text === value.name ? "" : text.trim();

	useEffect(() => {
		if (!open) return undefined;
		let current = true;
		const timer = setTimeout(async () => {
			try {
				const res = await apiFetch(`/api/admin/users?${new URLSearchParams({ page: 1, limit: 25, q })}`);
				if (!res.ok) throw new Error("load failed");
				const { items } = await res.json();
				if (current) setFound({ text: q, people: items, failed: false });
			} catch {
				if (current) setFound({ text: q, people: [], failed: true });
			}
		}, 300);
		return () => {
			current = false;
			clearTimeout(timer);
		};
	}, [q, open]);

	const loading = open && found.text !== q;
	return (
		<Autocomplete
			size="small"
			open={open}
			onOpen={() => setOpen(true)}
			onClose={() => {
				setOpen(false);
				setFound((f) => ({ ...f, text: null }));
			}}
			value={value}
			onChange={(_, person) => onChange(person)}
			inputValue={text}
			onInputChange={(_, next) => setText(next)}
			options={loading ? [] : found.people.filter((p) => p._id !== not?._id)}
			filterOptions={(people) => people}
			loading={loading}
			loadingText="Loading…"
			noOptionsText={found.failed ? "Could not load people." : "No one by that name."}
			getOptionLabel={(p) => p.name}
			getOptionKey={(p) => p._id}
			isOptionEqualToValue={(a, b) => a._id === b._id}
			renderOption={({ key, ...props }, p) => (
				<li key={key} {...props}>
					<span style={{ overflowWrap: "anywhere" }}>{p.name}<br /><small>{p.email}</small></span>
				</li>
			)}
			renderInput={(params) => <TextField {...params} label={label} sx={{ "& input": { fontSize: { xs: 16, md: 14 } } }} />}
			sx={{ flex: "1 1 200px", "& .MuiAutocomplete-clearIndicator": { visibility: value ? "visible" : undefined } }}
		/>
	);
}
