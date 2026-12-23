// People often leave out "https://" when they type a link ("forms.gle/abc"). Without it a browser reads the
// link as a page of our own site. Anything that doesn't look like a web address is left as typed.
const BARE_ADDRESS = /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}(?::\d+)?(?:[/?#]\S*)?$/i;

const withHttps = (link) => (BARE_ADDRESS.test(link) ? `https://${link}` : link);

module.exports = { withHttps };
