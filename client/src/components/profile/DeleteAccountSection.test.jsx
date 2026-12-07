import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import DeleteAccountSection from './DeleteAccountSection';
import { AuthContext } from '../../context/AuthContext';
import apiFetch from '../../utils/api';

vi.mock('../../utils/api', () => ({ default: vi.fn() }));

const ok = (body) => ({ ok: true, status: 200, json: async () => body });
const fail = (status, body) => ({ ok: false, status, json: async () => body });

const setup = (account = { email: 'maya@gmu.edu', hasPassword: true }, deleteResponse = ok({ message: 'Your account has been deleted.' })) => {
	const logout = vi.fn();
	apiFetch.mockImplementation(async (url, opts) => {
		if (url === '/api/auth/account' && !opts) return ok(account);
		if (url === '/api/auth/account' && opts?.method === 'DELETE') return deleteResponse;
		throw new Error(`unexpected ${url}`);
	});
	render(
		<AuthContext.Provider value={{ user: { id: 'u1' }, logout }}>
			<DeleteAccountSection />
		</AuthContext.Provider>
	);
	return { logout };
};

const openDialog = async () => {
	fireEvent.click(await screen.findByRole('button', { name: 'Delete my account' }));
	return screen.findByRole('dialog');
};

describe('DeleteAccountSection', () => {
	beforeEach(() => vi.clearAllMocks());

	it('explains what is deleted and keeps the delete button off until the email matches', async () => {
		setup();
		const dialog = await openDialog();
		expect(dialog).toHaveTextContent('posts, comments and messages');
		const confirm = screen.getByRole('button', { name: 'Delete permanently' });
		expect(confirm).toBeDisabled();

		fireEvent.change(screen.getByLabelText(/Type your email/), { target: { value: ' MAYA@gmu.edu ' } });
		fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
		expect(confirm).toBeEnabled();
	});

	it('sends the email and password, then signs the member out', async () => {
		const { logout } = setup();
		await openDialog();
		fireEvent.change(screen.getByLabelText(/Type your email/), { target: { value: 'maya@gmu.edu' } });
		fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
		fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));

		await waitFor(() => expect(logout).toHaveBeenCalled());
		const call = apiFetch.mock.calls.find(([, o]) => o?.method === 'DELETE');
		expect(JSON.parse(call[1].body)).toEqual({ confirmEmail: 'maya@gmu.edu', password: 'secret123' });
	});

	it('asks a Google-only member for the email alone', async () => {
		setup({ email: 'maya@gmu.edu', hasPassword: false });
		await openDialog();
		expect(screen.queryByLabelText('Password')).toBeNull();
		fireEvent.change(screen.getByLabelText(/Type your email/), { target: { value: 'maya@gmu.edu' } });
		expect(screen.getByRole('button', { name: 'Delete permanently' })).toBeEnabled();
	});

	it("shows the server's reason and stays signed in when deletion is refused", async () => {
		const { logout } = setup(undefined, fail(400, { message: 'Password is incorrect.' }));
		await openDialog();
		fireEvent.change(screen.getByLabelText(/Type your email/), { target: { value: 'maya@gmu.edu' } });
		fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong' } });
		fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));

		expect(await screen.findByText('Password is incorrect.')).toBeInTheDocument();
		expect(logout).not.toHaveBeenCalled();
	});
});
