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

	it('explains what is deleted and that sent messages stay', async () => {
		setup();
		const dialog = await openDialog();
		expect(dialog).toHaveTextContent('posts, comments, marketplace listings');
		expect(dialog).toHaveTextContent('Messages you sent stay');
		expect(screen.getByLabelText('Your email')).toHaveAttribute('type', 'email');
	});

	it('says why it cannot delete yet instead of doing nothing', async () => {
		const { logout } = setup();
		await openDialog();
		const confirm = screen.getByRole('button', { name: 'Delete permanently' });
		expect(confirm).toBeEnabled();

		fireEvent.click(confirm);
		expect(screen.getByRole('alert')).toHaveTextContent('Type your email to confirm.');
		fireEvent.change(screen.getByLabelText('Your email'), { target: { value: 'someone@gmu.edu' } });
		expect(screen.queryByRole('alert')).toBeNull();
		fireEvent.click(confirm);
		expect(screen.getByRole('alert')).toHaveTextContent("That email doesn't match. Type maya@gmu.edu exactly.");
		fireEvent.change(screen.getByLabelText('Your email'), { target: { value: 'MAYA@gmu.edu​' } });
		fireEvent.click(confirm);
		expect(screen.getByRole('alert')).toHaveTextContent('Type your password to confirm.');

		expect(apiFetch.mock.calls.some(([, o]) => o?.method === 'DELETE')).toBe(false);
		expect(logout).not.toHaveBeenCalled();
	});

	it('shows a connection error when the server cannot be reached', async () => {
		const { logout } = setup({ email: 'maya@gmu.edu', hasPassword: false }, fail(0, { message: 'Network offline' }));
		await openDialog();
		fireEvent.change(screen.getByLabelText('Your email'), { target: { value: 'maya@gmu.edu' } });
		fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));
		expect(await screen.findByText(/Could not reach the server/)).toBeInTheDocument();
		expect(logout).not.toHaveBeenCalled();
	});

	it('sends the email and password, then signs the member out', async () => {
		const { logout } = setup();
		await openDialog();
		fireEvent.change(screen.getByLabelText('Your email'), { target: { value: 'maya@gmu.edu' } });
		fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'secret123' } });
		fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));

		await waitFor(() => expect(logout).toHaveBeenCalledWith({ accountDeleted: true }));
		const call = apiFetch.mock.calls.find(([, o]) => o?.method === 'DELETE');
		expect(JSON.parse(call[1].body)).toEqual({ confirmEmail: 'maya@gmu.edu', password: 'secret123' });
	});

	it('asks a Google-only member for the email alone', async () => {
		setup({ email: 'maya@gmu.edu', hasPassword: false });
		await openDialog();
		expect(screen.queryByLabelText('Password')).toBeNull();
		fireEvent.change(screen.getByLabelText('Your email'), { target: { value: 'maya@gmu.edu' } });
		expect(screen.getByRole('button', { name: 'Delete permanently' })).toBeEnabled();
	});

	it("shows the server's reason and stays signed in when deletion is refused", async () => {
		const { logout } = setup(undefined, fail(400, { message: 'Password is incorrect.' }));
		await openDialog();
		fireEvent.change(screen.getByLabelText('Your email'), { target: { value: 'maya@gmu.edu' } });
		fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'wrong' } });
		fireEvent.click(screen.getByRole('button', { name: 'Delete permanently' }));

		expect(await screen.findByText('Password is incorrect.')).toBeInTheDocument();
		expect(logout).not.toHaveBeenCalled();
	});
});
