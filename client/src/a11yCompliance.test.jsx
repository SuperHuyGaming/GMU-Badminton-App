import { describe, it, expect, vi, beforeEach } from 'vitest';

// WCAG 2.1 Formula Helpers
function srgbToLinear(c) {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

function hexToRgb(hex) {
    hex = hex.replace('#', '');
    if (hex.length === 3) hex = hex.split('').map(x => x + x).join('');
    const num = parseInt(hex, 16);
    return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function getLuminance(rgb) {
    return 0.2126 * srgbToLinear(rgb[0]) + 0.7152 * srgbToLinear(rgb[1]) + 0.0722 * srgbToLinear(rgb[2]);
}

function getContrastRatio(hex1, hex2) {
    const l1 = getLuminance(hexToRgb(hex1));
    const l2 = getLuminance(hexToRgb(hex2));
    const lighter = Math.max(l1, l2);
    const darker = Math.min(l1, l2);
    return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
}

describe('Problem 19: Full WCAG 2.1 AA Accessibility & Contrast Compliance Suite', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    describe('Pillar 1: Color Contrast Verification (WCAG 2.1 Criterion 1.4.3 & 1.4.11)', () => {
        it('asserts light mode primary #004d26 exceeds 4.5:1 against light background', () => {
            expect(getContrastRatio('#004d26', '#f4f6f8')).toBeGreaterThanOrEqual(4.5);
        });

        it('asserts updated light mode warning #c43c00 exceeds 4.5:1 against white', () => {
            expect(getContrastRatio('#c43c00', '#ffffff')).toBeGreaterThanOrEqual(4.5);
        });

        it('asserts dark mode primary #80e27e exceeds 4.5:1 against #02120a', () => {
            expect(getContrastRatio('#80e27e', '#02120a')).toBeGreaterThanOrEqual(4.5);
        });

        it('asserts dark mode elevated muted text #94a3b8 exceeds 4.5:1 against #0f172a and #1e293b', () => {
            expect(getContrastRatio('#94a3b8', '#0f172a')).toBeGreaterThanOrEqual(4.5);
            expect(getContrastRatio('#94a3b8', '#1e293b')).toBeGreaterThanOrEqual(4.5);
        });

        it('asserts non-text bracket connector #64748b exceeds 3.0:1 on canvas surfaces', () => {
            expect(getContrastRatio('#64748b', '#0d131a')).toBeGreaterThanOrEqual(3.0);
            expect(getContrastRatio('#64748b', '#f8fafc')).toBeGreaterThanOrEqual(3.0);
        });

        it('asserts focus ring #38bdf8 on dark surfaces exceeds 3.0:1', () => {
            expect(getContrastRatio('#38bdf8', '#02120a')).toBeGreaterThanOrEqual(3.0);
        });

        it('asserts updated index.css light accent #7c3aed exceeds 4.5:1 against white', () => {
            expect(getContrastRatio('#7c3aed', '#ffffff')).toBeGreaterThanOrEqual(4.5);
        });
    });
});
