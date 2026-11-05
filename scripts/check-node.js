// Runs before `npm run dev`: fail early with a clear message on an old Node.
// 22.18 is the first 22.x that runs .ts files natively (used by `node --watch` in dev).
const [major, minor] = process.versions.node.split(".").map(Number);
if (major < 22 || (major === 22 && minor < 18)) {
  console.error(`\ntweetwall needs Node >= 22.18 (you have ${process.version}).`);
  console.error("Install the LTS from https://nodejs.org, then reopen your terminal.\n");
  process.exit(1);
}
