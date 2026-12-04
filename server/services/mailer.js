// server/services/mailer.js
// Sends email through Resend's HTTPS API (no SDK needed). Without RESEND_API_KEY the message is
// printed, but only on a developer's own machine: on Render (live or staging) or in production
// nothing of the body is printed, because a reset link in the logs would let anyone who can read
// them into the account.
const RESEND_URL = "https://api.resend.com/emails";
const DEFAULT_FROM = "Mason Badminton Connect <no-reply@bentruong.dev>";
const SEND_TIMEOUT_MS = 10 * 1000;

const isLocalMachine = () =>
	process.env.NODE_ENV !== "production" && !process.env.RENDER && !process.env.RENDER_SERVICE_ID;

async function sendEmail({ to, subject, text, html }) {
	const key = process.env.RESEND_API_KEY;
	if (!key) {
		if (!isLocalMachine()) {
			console.warn(`[mailer] RESEND_API_KEY is not set; "${subject}" was not sent.`);
		} else {
			console.log(`[mailer] RESEND_API_KEY not set, printing instead.\nTo: ${to}\nSubject: ${subject}\n\n${text}`);
		}
		return { sent: false };
	}

	const res = await fetch(RESEND_URL, {
		method: "POST",
		headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
		body: JSON.stringify({ from: process.env.EMAIL_FROM || DEFAULT_FROM, to: [to], subject, text, html }),
		signal: AbortSignal.timeout(SEND_TIMEOUT_MS),
	});
	if (!res.ok) {
		throw new Error(`Resend refused the email (HTTP ${res.status})`);
	}
	return { sent: true };
}

module.exports = { sendEmail };
