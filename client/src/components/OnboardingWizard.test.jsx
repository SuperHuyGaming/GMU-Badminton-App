// One-screen setup after sign-up: skill level and school, skippable. It must not overwrite what
// the member chose at sign-up (two-bot E2E: Alice picked "C Level" and was once reset to "D Level").
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import OnboardingWizard from './OnboardingWizard';
import { AuthContext } from '../context/AuthContext';
import apiFetch from '../utils/api';

vi.mock('../utils/api', () => ({ default: vi.fn() }));

const alice = { id: 'alice-1', _id: 'alice-1', name: 'Alice Bot', skillLevel: 'C Level', homeUniversity: 'George Mason University' };

const renderWizard = (user = alice) => {
    const updateUser = vi.fn();
    const onComplete = vi.fn();
    render(
        <AuthContext.Provider value={{ user, updateUser, setToastMessage: vi.fn() }}>
            <OnboardingWizard onComplete={onComplete} />
        </AuthContext.Provider>
    );
    return { updateUser, onComplete };
};

const profileBody = () => {
    const call = apiFetch.mock.calls.find(([url, o]) => url === '/api/profile' && o?.method === 'PUT');
    return call ? JSON.parse(call[1].body) : null;
};

const pick = async (label, option) => {
    fireEvent.mouseDown(screen.getByRole('combobox', { name: label }));
    fireEvent.click(within(await screen.findByRole('listbox')).getByRole('option', { name: option }));
};

describe('OnboardingWizard (one screen)', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        localStorage.clear();
        apiFetch.mockImplementation(async (url, opts) => ({
            ok: true,
            json: async () => ({ ...alice, ...JSON.parse(opts?.body || '{}') }),
        }));
    });

    it('is a single screen that starts from the sign-up choices and keeps them', async () => {
        const { onComplete } = renderWizard();
        expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
        expect(screen.getByRole('combobox', { name: /Skill level/ })).toHaveTextContent('C Level (Intermediate)');

        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(onComplete).toHaveBeenCalled());
        const body = profileBody();
        expect(body.onboardingComplete).toBe(true);
        expect(body).not.toHaveProperty('skillLevel');
        expect(body).not.toHaveProperty('homeUniversity');
    });

    // Sign-up replies don't include the school; the account's default is GMU.
    it('shows GMU as the school when the sign-up reply has none, and does not resend it', async () => {
        const { onComplete } = renderWizard({ ...alice, homeUniversity: undefined });
        expect(screen.getByRole('combobox', { name: /School/ })).toHaveTextContent('George Mason University (GMU)');
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(onComplete).toHaveBeenCalled());
        expect(profileBody()).toEqual({ onboardingComplete: true });
    });

    // The server only accepts D, C and B Level; offering anything else made sign-up fail.
    it('offers only the skill levels the server accepts, each explained', async () => {
        renderWizard({ ...alice, skillLevel: undefined });
        fireEvent.mouseDown(screen.getByRole('combobox', { name: /Skill level/ }));
        const options = (await screen.findAllByRole('option')).map((o) => o.textContent);
        expect(options).toEqual([
            expect.stringMatching(/^D Level.*Beginner/),
            expect.stringMatching(/^C Level.*Intermediate/),
            expect.stringMatching(/^B Level.*Advanced/),
        ]);
    });

    it('offers NOVA as a school and saves only what changed', async () => {
        const { onComplete } = renderWizard();
        await pick(/School/, /Northern Virginia Community College \(NOVA\)/);
        await pick(/Skill level/, /B Level \(Advanced\)/);
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        await waitFor(() => expect(onComplete).toHaveBeenCalled());
        expect(profileBody()).toEqual({ homeUniversity: 'Northern Virginia Community College', skillLevel: 'B Level', onboardingComplete: true });
    });

    it('can be skipped without changing anything', async () => {
        const { onComplete, updateUser } = renderWizard();
        fireEvent.click(screen.getByRole('button', { name: 'Skip for now' }));
        await waitFor(() => expect(onComplete).toHaveBeenCalled());
        expect(profileBody()).toEqual({ onboardingComplete: true });
        expect(updateUser).toHaveBeenCalledWith(expect.objectContaining({ onboardingComplete: true }));
    });

    it('says so and stays open when saving fails', async () => {
        apiFetch.mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
        const { onComplete } = renderWizard();
        fireEvent.click(screen.getByRole('button', { name: 'Save' }));
        expect(await screen.findByText(/Could not save/)).toBeInTheDocument();
        expect(onComplete).not.toHaveBeenCalled();
    });
});
