const { randomBytes, scrypt, timingSafeEqual } = require("node:crypto");
const { promisify } = require("node:util");
const derive = promisify(scrypt);
const params = { N: 32768, r: 8, p: 3, maxmem: 64 * 1024 * 1024 };
async function hashPassword(password) {
  if (typeof password !== "string" || password.length < 8 || password.length > 128) {
    const error = new Error("Password must contain 8–128 characters.");
    error.status = 400;
    throw error;
  }
  const salt = randomBytes(16);
  const digest = await derive(password, salt, 64, params);
  return `scrypt$${salt.toString("hex")}$${digest.toString("hex")}`;
}
async function verifyPassword(password, stored) {
  if (typeof password !== "string" || password.length > 128) return false;
  const match = /^scrypt\$([a-f0-9]{32})\$([a-f0-9]{128})$/.exec(stored || "");
  if (!match) return false; // Legacy plaintext credentials require a reset.
  const digest = await derive(password, Buffer.from(match[1], "hex"), 64, params);
  return timingSafeEqual(digest, Buffer.from(match[2], "hex"));
}
module.exports = { hashPassword, verifyPassword };
