// Loaded into the server company.sh starts (node --require): no name but
// localhost is found, so nothing goes out and no page says something else
// because GitHub answered this time and not the last.

const dns = require("node:dns");

const here = (name) => name === "localhost" || /^[\d.]+$|:/.test(name);
const unknown = (name) => Object.assign(new Error(`getaddrinfo ENOTFOUND ${name}`), { code: "ENOTFOUND", errno: -3008, syscall: "getaddrinfo", hostname: name });

const { lookup } = dns;
dns.lookup = (name, options, done = options) => (here(name) ? lookup(name, options, done) : process.nextTick(done, unknown(name)));
const ask = dns.promises.lookup;
dns.promises.lookup = async (name, options) => {
  if (!here(name)) throw unknown(name);
  return ask(name, options);
};
