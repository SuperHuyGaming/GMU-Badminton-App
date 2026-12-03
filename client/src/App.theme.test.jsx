import { describe, it, expect } from 'vitest';
import { createAppTheme } from './App';
import { brand, grey } from './theme';

describe('App Theme Tokens', () => {
	it('light mode: one brand green, neutral grey surfaces, opaque paper', () => {
		const theme = createAppTheme('light');
		expect(theme.palette.mode).toBe('light');
		expect(theme.palette.primary.main).toBe(brand[600]);
		expect(theme.palette.background.default).toBe(grey[50]);
		expect(theme.palette.background.paper).toBe('#ffffff');
		expect(theme.palette.text.primary).toBe(grey[900]);
		expect(theme.palette.divider).toBe(grey[200]);
	});

	it('dark mode: neutral dark surfaces with light text', () => {
		const theme = createAppTheme('dark');
		expect(theme.palette.mode).toBe('dark');
		expect(theme.palette.background.default).toBe(grey[950]);
		expect(theme.palette.background.paper).toBe(grey[900]);
		expect(theme.palette.text.primary).toBe(grey[50]);
	});

	it('uses an 8px grid, 8px control radius and no glassmorphism', () => {
		for (const mode of ['light', 'dark']) {
			const theme = createAppTheme(mode);
			expect(theme.spacing(1)).toBe('8px');
			expect(theme.shape.borderRadius).toBe(8);
			const paper = JSON.stringify(theme.components.MuiPaper.styleOverrides);
			const appBar = JSON.stringify(theme.components.MuiAppBar.styleOverrides);
			expect(paper).not.toMatch(/backdropFilter|blur/);
			expect(appBar).not.toMatch(/backdropFilter|blur/);
			expect(theme.typography.button.textTransform).toBe('none');
		}
	});

	it('limits card hover lift to clickable cards and 2px', () => {
		const card = createAppTheme('light').components.MuiCard.styleOverrides.root;
		expect(card['&:hover']).toBeUndefined();
		expect(card['&:has(> .MuiCardActionArea-root):hover'].transform).toBe('translateY(-2px)');
	});
});
