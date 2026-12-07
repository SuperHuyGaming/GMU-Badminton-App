// server/services/authEmails.js
// The two account emails. Plain and short: one button, and the link written out for mail apps
// that hide buttons.
const button = (href, label) =>
	`<a href="${href}" style="display:inline-block;background:#006633;color:#ffffff;padding:12px 20px;border-radius:8px;text-decoration:none;font-weight:600">${label}</a>`;

const wrap = (title, body) => `<!doctype html><html><body style="margin:0;padding:24px;background:#f4f6f5;font-family:Segoe UI,Arial,sans-serif;color:#10261a">
<div style="max-width:520px;margin:0 auto;background:#ffffff;border-radius:12px;padding:28px">
<p style="margin:0 0 16px;font-weight:700;color:#006633">Mason Badminton Connect</p>
<h1 style="font-size:20px;margin:0 0 12px">${title}</h1>
${body}
</div></body></html>`;

function resetPasswordEmail(link) {
	return {
		subject: "Reset your Mason Badminton Connect password",
		text: `Someone asked to reset the password for your Mason Badminton Connect account.\n\nChoose a new password here (the link works once, for 30 minutes):\n${link}\n\nIf it wasn't you, ignore this email; your password stays the same.`,
		html: wrap(
			"Reset your password",
			`<p>Someone asked to reset the password for your account. The link works once, for 30 minutes.</p>
<p style="margin:20px 0">${button(link, "Choose a new password")}</p>
<p style="font-size:13px;color:#4a5d51">Or open this link: <br><a href="${link}">${link}</a></p>
<p style="font-size:13px;color:#4a5d51">If it wasn't you, ignore this email; your password stays the same.</p>`
		),
	};
}

function verifyEmailEmail(link) {
	return {
		subject: "Confirm your email for Mason Badminton Connect",
		text: `Confirm your email address for Mason Badminton Connect (the link works for 24 hours):\n${link}\n\nIf you didn't sign up, ignore this email.`,
		html: wrap(
			"Confirm your email",
			`<p>One click confirms this address for your account. The link works for 24 hours.</p>
<p style="margin:20px 0">${button(link, "Confirm my email")}</p>
<p style="font-size:13px;color:#4a5d51">Or open this link: <br><a href="${link}">${link}</a></p>
<p style="font-size:13px;color:#4a5d51">If you didn't sign up, ignore this email.</p>`
		),
	};
}

module.exports = { resetPasswordEmail, verifyEmailEmail };
