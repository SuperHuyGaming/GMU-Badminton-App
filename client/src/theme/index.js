import { createTheme, alpha } from "@mui/material/styles";
import { brand, gold, grey, radius } from "./tokens";

export { brand, gold, grey, radius, layout, aboveBottomNav } from "./tokens";

const FONT = '"Inter", "Segoe UI", "Helvetica Neue", Arial, sans-serif';

// Light, short shadows: elevation 1-3 cover nearly every surface; higher levels are for menus and dialogs.
const makeShadows = (mode) => {
	const c = mode === "light" ? "16, 24, 32" : "0, 0, 0";
	const a = mode === "light" ? 1 : 2.5;
	const s = (y, b, o) => `0 ${y}px ${b}px rgba(${c}, ${(o * a).toFixed(3)})`;
	const levels = [
		"none",
		`${s(1, 2, 0.06)}`,
		`${s(1, 3, 0.08)}, ${s(1, 2, 0.04)}`,
		`${s(2, 6, 0.08)}, ${s(1, 2, 0.04)}`,
		`${s(4, 10, 0.08)}, ${s(2, 4, 0.04)}`,
		`${s(6, 16, 0.1)}, ${s(2, 6, 0.05)}`,
		`${s(8, 24, 0.12)}, ${s(3, 8, 0.05)}`,
		`${s(12, 32, 0.14)}, ${s(4, 10, 0.06)}`,
		`${s(16, 40, 0.16)}, ${s(6, 12, 0.06)}`,
	];
	return Array.from({ length: 25 }, (_, i) => levels[Math.min(i, levels.length - 1)]);
};

export const createAppTheme = (mode = "light") => {
	const light = mode === "light";
	const primary = light
		? { main: brand[600], dark: brand[800], light: brand[400], contrastText: "#ffffff" }
		: { main: brand[300], dark: brand[400], light: brand[200], contrastText: grey[950] };
	const divider = light ? grey[200] : alpha("#ffffff", 0.1);
	const focusRing = `2px solid ${primary.main}`;

	const theme = createTheme({
		palette: {
			mode,
			primary,
			secondary: gold,
			error: light ? { main: "#c62828", contrastText: "#ffffff" } : { main: "#f28b82", contrastText: grey[950] },
			warning: light ? { main: "#b45309", contrastText: "#ffffff" } : { main: "#fbbf24", contrastText: grey[950] },
			info: light ? { main: "#1d5fa8", contrastText: "#ffffff" } : { main: "#7cb4f0", contrastText: grey[950] },
			success: light ? { main: brand[600], contrastText: "#ffffff" } : { main: brand[300], contrastText: grey[950] },
			grey: { ...grey },
			divider,
			text: light
				? { primary: grey[900], secondary: grey[600], disabled: grey[400] }
				: { primary: grey[50], secondary: grey[300], disabled: grey[500] },
			background: light
				? { default: grey[50], paper: grey[0] }
				: { default: grey[950], paper: grey[900] },
			action: light
				? { hover: alpha(grey[900], 0.05), selected: alpha(brand[600], 0.1), focus: alpha(brand[600], 0.12) }
				: { hover: alpha("#ffffff", 0.06), selected: alpha(brand[300], 0.16), focus: alpha(brand[300], 0.2) },
		},
		spacing: 8,
		shape: { borderRadius: radius.md },
		shadows: makeShadows(mode),
		typography: {
			fontFamily: FONT,
			fontSize: 14,
			h1: { fontSize: "1.75rem", fontWeight: 700, lineHeight: 1.25, letterSpacing: "-0.01em" },
			h2: { fontSize: "1.5rem", fontWeight: 700, lineHeight: 1.3, letterSpacing: "-0.01em" },
			h3: { fontSize: "1.375rem", fontWeight: 700, lineHeight: 1.3 },
			h4: { fontSize: "1.25rem", fontWeight: 600, lineHeight: 1.35 },
			h5: { fontSize: "1.125rem", fontWeight: 600, lineHeight: 1.4 },
			h6: { fontSize: "1rem", fontWeight: 600, lineHeight: 1.45 },
			subtitle1: { fontSize: "0.9375rem", fontWeight: 600, lineHeight: 1.45 },
			subtitle2: { fontSize: "0.875rem", fontWeight: 600, lineHeight: 1.45 },
			body1: { fontSize: "0.9375rem", lineHeight: 1.55 },
			body2: { fontSize: "0.875rem", lineHeight: 1.5 },
			caption: { fontSize: "0.75rem", lineHeight: 1.45 },
			overline: { fontSize: "0.6875rem", fontWeight: 600, letterSpacing: "0.06em", lineHeight: 1.6 },
			button: { fontWeight: 600, textTransform: "none", letterSpacing: 0 },
		},
		transitions: {
			easing: {
				easeInOut: "cubic-bezier(0.4, 0, 0.2, 1)",
				easeOut: "cubic-bezier(0.2, 0, 0, 1)",
				easeIn: "cubic-bezier(0.4, 0, 1, 1)",
				sharp: "cubic-bezier(0.4, 0, 0.6, 1)",
			},
		},
	});

	const fast = theme.transitions.create(["background-color", "border-color", "color", "box-shadow", "transform"], {
		duration: 150,
	});

	theme.components = {
		MuiCssBaseline: {
			styleOverrides: {
				html: { colorScheme: light ? "light" : "dark", WebkitFontSmoothing: "antialiased", MozOsxFontSmoothing: "grayscale" },
				body: { backgroundColor: theme.palette.background.default, minHeight: "100vh" },
				"*:focus-visible": { outline: focusRing, outlineOffset: 2 },
				"::selection": { backgroundColor: alpha(primary.main, 0.2) },
			},
		},
		MuiButtonBase: {
			styleOverrides: {
				root: { "&.Mui-focusVisible": { outline: focusRing, outlineOffset: 2 } },
			},
		},
		MuiButton: {
			defaultProps: { disableElevation: true },
			styleOverrides: {
				root: {
					borderRadius: radius.md,
					transition: fast,
					"&:active": { transform: "translateY(1px)" },
				},
				sizeSmall: { padding: "4px 12px", minHeight: 32 },
				sizeMedium: { padding: "7px 16px", minHeight: 38 },
				sizeLarge: { padding: "10px 22px", minHeight: 44, fontSize: "0.9375rem" },
				outlined: { borderColor: light ? grey[300] : alpha("#ffffff", 0.2) },
			},
		},
		MuiIconButton: {
			styleOverrides: { root: { transition: fast } },
		},
		MuiFab: {
			defaultProps: { color: "primary" },
			styleOverrides: { root: { boxShadow: theme.shadows[4], transition: fast } },
		},
		MuiPaper: {
			defaultProps: { elevation: 0 },
			styleOverrides: {
				root: { backgroundImage: "none" },
				rounded: { borderRadius: radius.lg },
				outlined: { borderColor: divider },
			},
		},
		MuiCard: {
			defaultProps: { elevation: 0 },
			styleOverrides: {
				root: {
					borderRadius: radius.lg,
					border: `1px solid ${divider}`,
					boxShadow: theme.shadows[1],
					transition: fast,
					// Only cards that are links/buttons answer the pointer, and only by 2px.
					"&:has(> .MuiCardActionArea-root):hover": {
						transform: "translateY(-2px)",
						boxShadow: theme.shadows[3],
					},
				},
			},
		},
		MuiCardHeader: {
			styleOverrides: {
				root: { padding: theme.spacing(2, 2, 1) },
				title: { fontSize: "0.9375rem", fontWeight: 600 },
				subheader: { fontSize: "0.8125rem" },
			},
		},
		MuiCardContent: {
			styleOverrides: { root: { padding: theme.spacing(2), "&:last-child": { paddingBottom: theme.spacing(2) } } },
		},
		MuiCardActions: { styleOverrides: { root: { padding: theme.spacing(1, 2) } } },
		MuiAppBar: {
			defaultProps: { elevation: 0, color: "inherit" },
			styleOverrides: {
				root: {
					backgroundColor: theme.palette.background.paper,
					backgroundImage: "none",
					borderBottom: `1px solid ${divider}`,
				},
			},
		},
		MuiToolbar: {
			styleOverrides: { root: { minHeight: 56, "@media (min-width:600px)": { minHeight: 56 } } },
		},
		MuiChip: {
			styleOverrides: {
				root: { borderRadius: radius.md, fontWeight: 500, transition: fast },
				sizeSmall: { height: 24 },
			},
		},
		MuiOutlinedInput: {
			styleOverrides: {
				root: {
					borderRadius: radius.md,
					backgroundColor: theme.palette.background.paper,
					"&:hover:not(.Mui-focused):not(.Mui-error) .MuiOutlinedInput-notchedOutline": {
						borderColor: light ? grey[400] : alpha("#ffffff", 0.35),
					},
				},
				notchedOutline: { borderColor: light ? grey[300] : alpha("#ffffff", 0.18) },
				input: {
					"@media (max-width: 899.95px)": {
						fontSize: "1rem",
					},
					"&:-webkit-autofill": {
						WebkitBoxShadow: `0 0 0 100px ${theme.palette.background.paper} inset`,
						WebkitTextFillColor: theme.palette.text.primary,
						caretColor: theme.palette.text.primary,
						borderRadius: "inherit",
					},
				},
			},
		},
		MuiInputBase: {
			styleOverrides: {
				input: {
					"@media (max-width: 899.95px)": {
						fontSize: "1rem",
					},
				},
			},
		},
		MuiInputLabel: { styleOverrides: { root: { fontSize: "0.9375rem" } } },
		MuiTab: {
			styleOverrides: {
				root: { textTransform: "none", fontWeight: 600, fontSize: "0.875rem", minHeight: 44, minWidth: 0, padding: "10px 16px" },
			},
		},
		MuiTabs: { styleOverrides: { root: { minHeight: 44 }, indicator: { height: 3, borderRadius: "3px 3px 0 0" } } },
		MuiDialog: {
			styleOverrides: { paper: { borderRadius: radius.lg, boxShadow: theme.shadows[8] } },
		},
		MuiDialogTitle: { styleOverrides: { root: { fontSize: "1.125rem", fontWeight: 600, padding: theme.spacing(2.5, 3, 1.5) } } },
		MuiDialogContent: { styleOverrides: { root: { padding: theme.spacing(1.5, 3) } } },
		MuiDialogActions: { styleOverrides: { root: { padding: theme.spacing(1.5, 3, 2.5), gap: theme.spacing(1) } } },
		MuiMenu: { styleOverrides: { paper: { borderRadius: radius.md, boxShadow: theme.shadows[6], border: `1px solid ${divider}` } } },
		MuiPopover: { styleOverrides: { paper: { borderRadius: radius.md } } },
		MuiMenuItem: { styleOverrides: { root: { fontSize: "0.875rem", minHeight: 40, borderRadius: radius.sm, margin: "0 4px" } } },
		MuiListItemButton: { styleOverrides: { root: { borderRadius: radius.md } } },
		MuiListItemIcon: { styleOverrides: { root: { minWidth: 36, color: "inherit" } } },
		MuiTooltip: {
			defaultProps: { arrow: false },
			styleOverrides: { tooltip: { fontSize: "0.75rem", fontWeight: 500, backgroundColor: grey[800], borderRadius: radius.sm } },
		},
		MuiTableCell: {
			styleOverrides: {
				root: { borderBottomColor: divider, padding: theme.spacing(1.25, 2) },
				head: { fontWeight: 600, fontSize: "0.75rem", textTransform: "uppercase", letterSpacing: "0.04em", color: theme.palette.text.secondary, backgroundColor: light ? grey[25] : grey[850] },
			},
		},
		MuiAlert: { styleOverrides: { root: { borderRadius: radius.md } } },
		MuiAvatar: {
			styleOverrides: {
				root: { fontWeight: 600 },
				colorDefault: { backgroundColor: light ? brand[100] : brand[800], color: light ? brand[800] : brand[100] },
			},
		},
		MuiBadge: { styleOverrides: { badge: { fontWeight: 600 } } },
		MuiSkeleton: { defaultProps: { animation: "wave" }, styleOverrides: { rounded: { borderRadius: radius.md } } },
		MuiDivider: { styleOverrides: { root: { borderColor: divider } } },
		MuiBottomNavigation: { styleOverrides: { root: { height: 56, backgroundColor: theme.palette.background.paper } } },
		MuiBottomNavigationAction: {
			styleOverrides: { root: { minWidth: 0, padding: "6px 4px", "&.Mui-selected": { color: primary.main } }, label: { fontSize: "0.6875rem", fontWeight: 600, "&.Mui-selected": { fontSize: "0.6875rem" } } },
		},
		MuiLink: { defaultProps: { underline: "hover" } },
	};

	return theme;
};

export default createAppTheme;
