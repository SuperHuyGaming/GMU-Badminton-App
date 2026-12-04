// Design tokens: the only place raw colour values live. Components read them through the MUI
// theme (`theme.palette.*`, `theme.shadows`, `theme.shape`) — never copy a hex into a component.

// Brand: Mason green. One brand colour; gold is a small accent only (badges, avatar fallbacks).
export const brand = {
	50: "#e8f3ed",
	100: "#c5e1d1",
	200: "#9ecdb2",
	300: "#6fb58e",
	400: "#3f9b69",
	500: "#1a8250",
	600: "#006633", // primary (light)
	700: "#005529",
	800: "#004420",
	900: "#003318",
};

export const gold = { main: "#f2c230", dark: "#c99a00", contrastText: "#1f1a00" };

// Neutral greys (slightly cool) for surfaces, borders and text.
export const grey = {
	0: "#ffffff",
	25: "#fafbfb",
	50: "#f4f5f6",
	100: "#eceef0",
	200: "#dfe2e5",
	300: "#c9ced3",
	400: "#9aa1a9",
	500: "#6c747d",
	600: "#4d555e",
	700: "#363d45",
	800: "#22282e",
	850: "#1a1f24",
	900: "#121619",
	950: "#0b0e10",
};

export const radius = { sm: 6, md: 8, lg: 12 };

// Layout constants shared by the shell and pages.
export const layout = {
	appBarHeight: 56,
	sideNavWidth: 240,
	sideNavRailWidth: 72,
	bottomNavHeight: 56,
	feedWidth: 680,
	pageWidth: 1120,
	// The Community feed and single posts use more of a wide monitor; other pages stay at pageWidth.
	wideWidth: 1400,
	sidePanelWidth: 300,
};

// Bottom offset for floating controls on phones: clears the bottom nav and the iOS home indicator.
export const aboveBottomNav = (gap = 16) => `calc(${layout.bottomNavHeight + gap}px + env(safe-area-inset-bottom))`;
