// server/services/mailer.js
// Sends email through Resend's HTTPS API (no SDK needed). Without RESEND_API_KEY the message is
// printed for local testing; in production nothing of the body is printed, because a reset link in
// the logs would let anyone who can read them into the account.
const RESEND_URL = "https://api.resend.com/emails";
const DEFAULT_FROM = "Mason Badminton Connect <no-reply@bentruong.dev>";

async function sendEmail({ to, subject, text, html }) {
	const key = process.env.RESEND_API_KEY;
	if (!key) {
		if (process.env.NODE_ENV === "production") {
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
	});
	if (!res.ok) {
		throw new Error(`Resend refused the email (HTTP ${res.status})`);
	}
	return { sent: true };
}

module.exports = { sendEmail };
