const net = require("net");

// Render puts Cloudflare and its own balancers in front of the app, so the last hop Express trusts is one of
// theirs, and everybody would share its rate limits. Cloudflare sets this header itself; elsewhere anyone could.
const clientIp = (req, _res, next) => {
	const onRender = process.env.RENDER || process.env.RENDER_SERVICE_ID;
	const address = onRender ? String(req.headers["cf-connecting-ip"] || "").trim() : "";
	if (net.isIP(address)) Object.defineProperty(req, "ip", { value: address, configurable: true, enumerable: true });
	next();
};

module.exports = clientIp;
