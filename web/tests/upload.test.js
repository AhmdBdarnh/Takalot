const test = require("node:test");
const assert = require("node:assert/strict");
const express = require("express");
const router = require("../router/flaskApiRouter/uploadImageRouter");
test("image upload rejects unauthenticated requests", async () => {
  const app = express();
  app.use("/api", router);
  const server = app.listen(0, "127.0.0.1");
  try {
    await new Promise(resolve => server.once("listening",resolve));
    const response = await fetch(`http://127.0.0.1:${server.address().port}/api/upload-image`, {method:"POST"});
    assert.equal(response.status,401);
  } finally { server.close(); }
});
