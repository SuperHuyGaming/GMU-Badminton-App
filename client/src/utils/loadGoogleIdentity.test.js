import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import loadGoogleIdentity, { GSI_SCRIPT_SRC, __resetGoogleIdentityLoaderForTests } from './loadGoogleIdentity';

describe('loadGoogleIdentity', () => {
	beforeEach(() => {
		__resetGoogleIdentityLoaderForTests();
		delete window.google;
		document.querySelectorAll(`script[src="${GSI_SCRIPT_SRC}"]`).forEach((el) => el.remove());
	});

	afterEach(() => {
		__resetGoogleIdentityLoaderForTests();
		delete window.google;
		document.querySelectorAll(`script[src="${GSI_SCRIPT_SRC}"]`).forEach((el) => el.remove());
	});

	it('resolves immediately when window.google.accounts.id is already loaded without injecting a script', async () => {
		const fakeGis = { initialize: () => {}, renderButton: () => {} };
		window.google = { accounts: { id: fakeGis } };

		const result = await loadGoogleIdentity();
		expect(result).toBe(fakeGis);
		expect(document.querySelectorAll(`script[src="${GSI_SCRIPT_SRC}"]`)).toHaveLength(0);
	});

	it('injects the GSI script once with async/defer and reuses the in-flight promise', async () => {
		const p1 = loadGoogleIdentity();
		const p2 = loadGoogleIdentity();

		const scripts = document.querySelectorAll(`script[src="${GSI_SCRIPT_SRC}"]`);
		expect(scripts).toHaveLength(1);
		expect(scripts[0].async).toBe(true);
		expect(scripts[0].defer).toBe(true);

		const fakeGis = { initialize: () => {}, renderButton: () => {} };
		window.google = { accounts: { id: fakeGis } };
		scripts[0].dispatchEvent(new Event('load'));

		const [r1, r2] = await Promise.all([p1, p2]);
		expect(r1).toBe(fakeGis);
		expect(r2).toBe(fakeGis);
	});

	it('rejects when the script fails to load and allows retrying later', async () => {
		const p1 = loadGoogleIdentity();
		const script = document.querySelector(`script[src="${GSI_SCRIPT_SRC}"]`);
		expect(script).not.toBeNull();

		script.dispatchEvent(new Event('error'));
		await expect(p1).rejects.toThrow(/Failed to load Google Identity Services/i);

		// Failed script removed so a retry can inject cleanly
		const p2 = loadGoogleIdentity();
		const retryScript = document.querySelector(`script[src="${GSI_SCRIPT_SRC}"]`);
		expect(retryScript).not.toBeNull();

		const fakeGis = { initialize: () => {}, renderButton: () => {} };
		window.google = { accounts: { id: fakeGis } };
		retryScript.dispatchEvent(new Event('load'));

		await expect(p2).resolves.toBe(fakeGis);
	});
});
