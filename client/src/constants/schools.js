// Schools members can pick. NOVA students can't buy a Mason Rec day pass, but they're welcome here.
export const SCHOOLS = [
	{ value: "George Mason University", label: "George Mason University (GMU)" },
	{ value: "Northern Virginia Community College", label: "Northern Virginia Community College (NOVA)" },
	{ value: "Virginia Tech", label: "Virginia Tech (VT)" },
	{ value: "University of Virginia", label: "University of Virginia (UVA)" },
	{ value: "Virginia Commonwealth University", label: "Virginia Commonwealth University (VCU)" },
	{ value: "University of Maryland", label: "University of Maryland (UMD)" },
	{ value: "George Washington University", label: "George Washington University (GWU)" },
	{ value: "American University", label: "American University" },
	{ value: "Georgetown University", label: "Georgetown University" },
	{ value: "Other", label: "Other" },
];

export const isSchool = (value) => SCHOOLS.some((s) => s.value === value);
