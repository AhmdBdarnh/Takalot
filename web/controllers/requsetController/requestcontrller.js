const reqRepository = require("../../repository/requestRepostiory/requesRepos");
const { NotFoundError, BadRequsetError } = require("../../errors/err");
const { getParameter } = require("../usersController/usersControllers");
require("dotenv").config();
const sgMail = require("@sendgrid/mail");
if (process.env.SENDGRID_API_KEY) {
  sgMail.setApiKey(process.env.SENDGRID_API_KEY);
} else {
  console.warn(
    "SENDGRID_API_KEY is not set. Email notifications are disabled.",
  );
}
const socketIO = require("../../io");

async function notifyRelevantTechnicals(matchingTechnicals, newRequest) {
  for (const technical of matchingTechnicals) {
    const msg = {
      to: technical.email, // recipient email from the technical document
      from: process.env.SENDGRID_FROM_EMAIL, // Verified sender email in SendGrid
      subject: `New Request Available in ${newRequest.category}`, // Subject line
      text: `Hello ${technical.fullName},\n\nA new request in your category "${newRequest.category}" has been opened. Details: ${newRequest.details}`, // Plain text body
    };

    try {
      if (process.env.SENDGRID_API_KEY && process.env.SENDGRID_FROM_EMAIL)
        await sgMail.send({
          to: msg.to,
          from: msg.from,
          subject: msg.subject,
          text: msg.text,
        });
    } catch (error) {
      console.error("Email notification failed.");
    }

    socketIO.sendNotificationToUser(technical._id.toString(), "newRequest", {
      title: `New Request in ${newRequest.category}`,
      message: `A new request in your category "${newRequest.category}" has been opened. Details: ${newRequest.details}`,
      requestId: newRequest._id,
      category: newRequest.category,
      details: newRequest.details,
    });
  }
}

// Controller method for uploading image
const request_post = async (req, res) => {
  try {
    const { req_id, category, details } = req.body;
    if (
      req_id &&
      (typeof req_id !== "string" || !/^[a-f0-9]{24}$/.test(req_id))
    )
      return res.sendStatus(400);
    const safeCategory = typeof category === "string" ? category.trim() : "";
    const normalizedDetails = typeof details === "string" ? details.trim() : "";
    const helpseekerId = getParameter(req, "helpseekerID");
    if (!/^[a-f\d]{24}$/i.test(helpseekerId || "")) {
      return res.redirect("/login");
    }

    if (
      !["pip", "power socket", "door handlers"].includes(safeCategory) ||
      !normalizedDetails ||
      normalizedDetails.length > 3000
    )
      return res.status(400).send("Invalid category or issue description.");
    const data = { category: safeCategory, details: normalizedDetails };
    if (req.file) {
      try {
        const sharp = require("sharp");
        const input = sharp(req.file.buffer, {
          limitInputPixels: 12000000,
          failOn: "warning",
        });
        const metadata = await input.metadata();
        if ("image/" + metadata.format !== req.file.mimetype)
          return res.sendStatus(415);
        const image = await input
          .rotate()
          .resize(1920, 1920, { fit: "inside", withoutEnlargement: true })
          .jpeg()
          .toBuffer();
        data.image = {
          filename: "issue.jpg",
          contentType: "image/jpeg",
          image,
        };
      } catch {
        return res.sendStatus(415);
      }
    }
    const result = await require("../../marketplace").saveRequest(
      helpseekerId,
      req_id,
      data,
    );
    if (result.status) return res.sendStatus(result.status);
    await notifyRelevantTechnicals(result.technicians, result.request);
    return res.redirect("/home/helpseeker/requests");
  } catch (err) {
    console.error("Request operation failed.");
    return res.status(500).send("Error uploading image");
  }
};

// add new request to db
const getReqPage = async (req, res) => {
  try {
    const userId = getParameter(req, "helpseekerID");
    if (!/^[a-f\d]{24}$/i.test(userId || "")) return res.redirect("/login");
    res.render("Helpseeker-requestform", {
      userId,
      selectedCategory: req.query.category || "",
    });
  } catch (err) {
    throw err;
  }
};

// get all request in db

// update request
const req_update = async (req, res) => {
  const userId = getParameter(req, "helpseekerID");
  const requestID = req.body.requestID;
  if (!/^[a-f\d]{24}$/i.test(userId || "")) return res.redirect("/login");
  const requestData = await reqRepository.getReqById(requestID);
  if (!requestData || requestData.helpseekerId !== userId) {
    return res.status(404).send("Request not found.");
  }
  res.render("Helpseeker-requestform", { requestID, userId, requestData });
};

// delete request
const req_delete = async (req, res) => {
  const requestId = req.body.requestID;
  const helpseekerId = getParameter(req, "helpseekerID");
  if (!/^[a-f\d]{24}$/i.test(helpseekerId || "")) return res.redirect("/login");
  const status = await require("../../marketplace").remove(
    helpseekerId,
    requestId,
  );
  if (status !== 200) return res.sendStatus(status);
  return res.redirect("/home/helpseeker/requests");
};

// get all request in db

module.exports = {
  request_post,
  req_update,
  req_delete,
  getReqPage,

  // uploadImage,
};
