const isEmail = require("../utils/isEmail");
const { validateLogin, validateRegistration } = require("../middleware/validator");

const statusOf = (validate, body) => {
	const res = { statusCode: 200, status(code) { this.statusCode = code; return this; }, json() { return this; } };
	const next = jest.fn();
	validate({ body }, res, next);
	return next.mock.calls.length ? "next" : res.statusCode;
};

it.each(["huy@gmu.edu", "a.b+c@mail.gmu.edu", "  huy@gmu.edu  ".trim()])("accepts %s", (email) => expect(isEmail(email)).toBe(true));

it.each([["no at sign", "gmu.edu"], ["no dot", "a@gmu"], ["a space", "a b@gmu.edu"], ["two at signs", "a@b@gmu.edu"],
	["nothing", ""], ["an object", { $gt: "" }], ["a list", ["a@gmu.edu"]], ["too long", `${"a".repeat(250)}@gmu.edu`]])(
	"refuses %s", (_name, email) => expect(isEmail(email)).toBe(false));

// A 1 MB "a@....... " used to keep the server busy for minutes, for everyone.
it.each([["sign-in", validateLogin], ["sign-up", validateRegistration]])("%s answers a huge address at once", (_name, validate) => {
	const started = Date.now();
	const email = `a@${".".repeat(60000)} `;
	expect(statusOf(validate, { firstName: "A", lastName: "B", email, password: "secret1" })).toBe(400);
	expect(Date.now() - started).toBeLessThan(200);
});

it("lets a normal sign-in through", () => {
	expect(statusOf(validateLogin, { email: "huy@gmu.edu", password: "x" })).toBe("next");
});
