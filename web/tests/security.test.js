const test = require("node:test");
const assert = require("node:assert/strict");
const { hashPassword, verifyPassword } = require("../security/passwords");
const { authorizedIds } = require("../io");
test("password hashes are salted and validate only the correct password", async () => {
  const a = await hashPassword("example-test-pass");
  const b = await hashPassword("example-test-pass");
  assert.notEqual(a, b);
  assert.equal(await verifyPassword("example-test-pass", a), true);
  assert.equal(await verifyPassword("wrong-password", a), false);
});
test("plaintext and malformed stored passwords fail closed", async () => {
  assert.equal(await verifyPassword("example-test-pass", "example-test-pass"), false);
  assert.equal(await verifyPassword("example-test-pass", "scrypt$broken"), false);
  await assert.rejects(hashPassword("short"));
});
test("socket authorization uses authenticated session identities", () => {
  assert.deepEqual(authorizedIds({ userId: "0123456789abcdef01234567" }), []);
  assert.deepEqual(authorizedIds({ helpseekerID: "0123456789abcdef01234567" }), ["0123456789abcdef01234567"]);
  assert.deepEqual(authorizedIds({ technicalId: "bad" }), []);
});
