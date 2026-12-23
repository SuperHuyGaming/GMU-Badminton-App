// The profile set-up wizard must follow the account, not the browser: new sign-ups are marked
// "not onboarded", finishing the wizard marks the account done, and older accounts (no flag) are
// never asked again. Login and sign-up send the flag to the app.
const request = require('supertest');
const express = require('express');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');

jest.mock('express-rate-limit', () => () => (_req, _res, next) => next());

const authRoutes = require('../routes/auth');
const { router: profileRoutes } = require('../routes/profile');
const User = require('../models/User');
const RefreshToken = require('../models/RefreshToken');
const { JWT_SECRET } = require('../config/jwtSecret');

const app = express();
app.use(express.json());
app.use('/api/auth', authRoutes);
app.use('/api/profile', profileRoutes);

const userId = '686000000000000000000001';
const token = jwt.sign({ id: userId, userId, role: 'user', name: 'Pat' }, JWT_SECRET);

describe('onboarding flag lives on the account', () => {
	beforeEach(() => {
		jest.restoreAllMocks();
		jest.spyOn(RefreshToken, 'createToken').mockResolvedValue('refresh-token');
	});

	it('marks a brand-new sign-up as not onboarded yet and says so in the response', async () => {
		jest.spyOn(User, 'findOne').mockResolvedValue(null);
		jest.spyOn(User, 'find').mockResolvedValue([]);
		let saved;
		jest.spyOn(User.prototype, 'save').mockImplementation(function save() {
			saved = this;
			return Promise.resolve(this);
		});

		const res = await request(app).post('/api/auth/register').send({
			firstName: 'Pat',
			lastName: 'Player',
			email: 'pat.player@gmu.edu',
			password: 'Str0ng!Passw0rd',
		});

		expect(res.statusCode).toBe(201);
		expect(saved.onboardingComplete).toBe(false);
		expect(res.body.user.onboardingComplete).toBe(false);
	});

	it('login sends the flag as stored, and leaves it out for older accounts that never had one', async () => {
		jest.spyOn(bcrypt, 'compare').mockResolvedValue(true);
		jest.spyOn(User, 'find').mockResolvedValue([]);
		jest.spyOn(User, 'findOne')
			.mockResolvedValueOnce({ _id: userId, name: 'Old Player', email: 'old@gmu.edu', password: 'h', role: 'user' })
			.mockResolvedValueOnce({ _id: userId, name: 'Done Player', email: 'done@gmu.edu', password: 'h', role: 'user', onboardingComplete: true });

		const older = await request(app).post('/api/auth/login').send({ email: 'old@gmu.edu', password: 'Str0ng!Passw0rd' });
		const done = await request(app).post('/api/auth/login').send({ email: 'done@gmu.edu', password: 'Str0ng!Passw0rd' });

		expect(older.statusCode).toBe(200);
		expect(older.body.user).not.toHaveProperty('onboardingComplete');
		expect(done.body.user.onboardingComplete).toBe(true);
	});

	it('finishing the wizard marks the account as onboarded', async () => {
		const select = jest.fn().mockResolvedValue({ _id: userId, name: 'Pat', onboardingComplete: true });
		const update = jest.spyOn(User, 'findByIdAndUpdate').mockReturnValue({ select });

		const res = await request(app)
			.put('/api/profile')
			.set('Authorization', `Bearer ${token}`)
			.send({ bio: 'Smashes a lot', onboardingComplete: true });

		expect(res.statusCode).toBe(200);
		expect(update.mock.calls[0][1]).toMatchObject({ onboardingComplete: true });
	});

	it('cannot be used to put an account back into onboarding', async () => {
		const select = jest.fn().mockResolvedValue({ _id: userId, name: 'Pat' });
		const update = jest.spyOn(User, 'findByIdAndUpdate').mockReturnValue({ select });

		await request(app)
			.put('/api/profile')
			.set('Authorization', `Bearer ${token}`)
			.send({ bio: 'x', onboardingComplete: false });

		expect(update.mock.calls[0][1].onboardingComplete).toBeUndefined();
	});
});
