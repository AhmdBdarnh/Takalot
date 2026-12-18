const express = require("express");
const axios = require("axios");
const FormData = require("form-data");
const upload = require("../../Middleware/img");
const router = express.Router();
router.post("/upload-image", (req, res, next) => {
  if (!req.session?.helpseekerID) return res.status(401).send("Authentication required.");
  next();
}, upload.single("image"), async (req, res) => {
  if (!req.file) return res.status(400).send("No image uploaded.");
  try {
    const form = new FormData();
    form.append("image", req.file.buffer, { filename: "issue-image", contentType: req.file.mimetype });
    const { data } = await axios.post(process.env.PYTHON_API_URL || "http://localhost:5000/predict", form, {
      headers: form.getHeaders(), timeout: 15000, maxRedirects: 0, maxBodyLength: 6 * 1024 * 1024, maxContentLength: 4096,
    });
    if (!["pip", "handel_door", "power_socket"].includes(data.category)) return res.status(502).send("Invalid classifier response.");
    return res.json({ category: data.category });
  } catch (error) {
    if ([400, 413, 415].includes(error.response?.status)) return res.status(400).send("Invalid image.");
    return res.status(503).send("Classifier unavailable. Please choose a category manually.");
  }
});
module.exports = router;
