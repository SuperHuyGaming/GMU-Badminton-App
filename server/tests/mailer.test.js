const { sendEmail } = require("../services/mailer");

describe("mailer (Resend over HTTPS, console fallback)", () => {
	const env = { ...process.env };
	let logSpy;

	beforeEach(() => {
		global.fetch = jest.fn();
		logSpy = jest.spyOn(console, "log").mockImplementation(() => {});
		jest.spyOn(console, "warn").mockImplementation(() => {});
	});

	afterEach(() => {
		process.env = { ...env };
		jest.restoreAllMocks();
		delete global.fetch;
	});

	const message = { to: "maya@example.com", subject: "Reset your password", text: "Link: https://x/reset?token=SECRET", html: "<p>SECRET</p>" };

	it("sends through Resend's API when RESEND_API_KEY is set", async () => {
		process.env.RESEND_API_KEY = "re_test_key";
		process.env.EMAIL_FROM = "Mason Badminton Connect <no-reply@bentruong.dev>";
		global.fetch.mockResolvedValue({ ok: true, json: async () => ({ id: "email_1" }) });

		const result = await sendEmail(message);

		expect(result).toEqual({ sent: true });
		const [url, init] = global.fetch.mock.calls[0];
		expect(url).toBe("https://api.resend.com/emails");
		expect(init.method).toBe("POST");
		expect(init.headers.Authorization).toBe("Bearer re_test_key");
		expect(JSON.parse(init.body)).toEqual({
			from: "Mason Badminton Connect <no-reply@bentruong.dev>",
			to: ["maya@example.com"],
			subject: "Reset your password",
			text: message.text,
			html: message.html,
		});
	});

	it("throws when Resend refuses, so callers can log the failure", async () => {
		process.env.RESEND_API_KEY = "re_test_key";
		global.fetch.mockResolvedValue({ ok: false, status: 422, json: async () => ({ message: "bad from" }) });
		await expect(sendEmail(message)).rejects.toThrow(/422/);
	});

	it("without a key outside production, prints the email (with its link) for local testing", async () => {
		delete process.env.RESEND_API_KEY;
		delete process.env.RENDER;
		process.env.NODE_ENV = "development";
		const result = await sendEmail(message);
		expect(result).toEqual({ sent: false });
		expect(global.fetch).not.toHaveBeenCalled();
		expect(logSpy.mock.calls.flat().join(" ")).toContain("SECRET");
	});

	it("on Render (staging too) never prints the body, whatever NODE_ENV says", async () => {
		delete process.env.RESEND_API_KEY;
		process.env.NODE_ENV = "staging";
		process.env.RENDER = "true";
		await sendEmail(message);
		const printed = [...logSpy.mock.calls, ...console.warn.mock.calls].flat().join(" ");
		expect(printed).not.toContain("SECRET");
	});

	it("gives Resend 10 seconds, then gives up", async () => {
		process.env.RESEND_API_KEY = "re_test_key";
		global.fetch.mockResolvedValue({ ok: true });
		await sendEmail(message);
		expect(global.fetch.mock.calls[0][1].signal).toBeInstanceOf(AbortSignal);
	});

	it("without a key in production, never prints the email body (a link in logs would be a way in)", async () => {
		delete process.env.RESEND_API_KEY;
		process.env.NODE_ENV = "production";
		const result = await sendEmail(message);
		expect(result).toEqual({ sent: false });
		const printed = [...logSpy.mock.calls, ...console.warn.mock.calls].flat().join(" ");
		expect(printed).not.toContain("SECRET");
	});
});
