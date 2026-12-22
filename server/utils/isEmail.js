// The length is checked first: on a very long value the pattern takes minutes and blocks the whole server.
const MAX_LENGTH = 254; // the longest address email allows

const isEmail = (value) =>
	typeof value === "string" && value.length <= MAX_LENGTH && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

module.exports = isEmail;
