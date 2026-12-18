const userRepository = require("../../repository/userRepository/userRepos");
const techRepository = require("../../repository/technicalReoistory/technicalRepos");
const reqRepository = require("../../repository/requestRepostiory/requesRepos");
const offersRep = require("../../repository/offerRepository/offerRepos");
const { NotFoundError, BadRequsetError } = require("../../errors/err");

const isValidUserId = (id) =>
  typeof id === "string" && /^[a-f\d]{24}$/i.test(id);

function saveParameter(req, key, value) {
  req.session[key] = value;
}

function getParameter(req, key) {
  return req.session?.[key] || null;
}

const getOffers = async (req, res) => {
  const helpseekerId = getParameter(req, "helpseekerID");
  if (!isValidUserId(helpseekerId)) return res.redirect("/login");

  const requests = await reqRepository.getRequestByUserID(helpseekerId);
  if (!requests) throw new NotFoundError("Requests");

  const allOffers = await Promise.all(
    requests.map((request) => offersRep.getofferByReqId(request._id)),
  );
  const technicalIDs = allOffers.flatMap((offers) =>
    Array.isArray(offers) ? offers.map((offer) => offer.technicalID) : [],
  );
  const technicalDetails = await Promise.all(
    technicalIDs.map((technicalID) =>
      techRepository.getTechincalById(technicalID),
    ),
  );

  return res.render("helpsekeerOffers", {
    allOffers,
    requests,
    technicalDetails,
    userId: helpseekerId,
  });
};

const user_post = async (req, res) => {
  const newUser = await userRepository.addUser(
    Object.fromEntries(
      ["userName", "password", "fullName", "address", "phoneNumber"].map(
        (key) => [key, req.body[key]],
      ),
    ),
  );
  if (!newUser) throw new BadRequsetError("User registration failed");
  return res.redirect("/login");
};

const getSignup = async (req, res) => {
  return res.render("userSignup");
};

const getLogin = async (req, res) => {
  const role = req.query.role === "technical" ? "technical" : "helpseeker";
  return res.render("pages-login", { role });
};

const logout = async (req, res) => {
  try {
    require("../../io").revoke(req.sessionID);
    await new Promise((resolve, reject) => {
      req.session.destroy((error) => (error ? reject(error) : resolve()));
    });
    res.clearCookie("connect.sid");
    return res.redirect("/login");
  } catch (err) {
    return res.status(500).json({ message: "Unable to complete request." });
  }
};

const getProfile = async (req, res) => {
  try {
    const helpseekerId = getParameter(req, "helpseekerID");
    if (!isValidUserId(helpseekerId)) return res.redirect("/login");
    const user = await userRepository.getUserByID(helpseekerId);
    if (!user) return res.redirect("/login");
    return res.render("HelpSeeker-profile", { user });
  } catch (err) {
    throw err;
  }
};

const post_Login = async (req, res) => {
  const { userName, password } = req.body;
  if (
    typeof userName !== "string" ||
    typeof password !== "string" ||
    userName.length > 100 ||
    password.length > 128
  )
    return res.status(400).send("Invalid credentials.");
  if (req.body.role === "technical") {
    const technical = await techRepository.checkUser(userName, password);
    if (technical && technical.isMatch) {
      require("../../io").revoke(req.sessionID);
      await new Promise((resolve, reject) =>
        req.session.regenerate((error) => (error ? reject(error) : resolve())),
      );
      saveParameter(req, "technicalId", technical.technicalId.toString());
      return res.redirect("/home/technical");
    }
  } else {
    const user = await userRepository.checkUser(userName, password);
    if (user && user.isMatch) {
      require("../../io").revoke(req.sessionID);
      await new Promise((resolve, reject) =>
        req.session.regenerate((error) => (error ? reject(error) : resolve())),
      );
      saveParameter(req, "helpseekerID", user.userId.toString());
      return res.redirect("/home/helpseeker");
    }
  }

  return res.redirect("/login");
};

const getUserPage = async (req, res) => {
  const userId = getParameter(req, "helpseekerID");
  if (!isValidUserId(userId)) return res.redirect("/login");
  return res.render("helpSeeker-index", { userId });
};

const getRequests = async (req, res) => {
  const helpseekerId = getParameter(req, "helpseekerID");
  if (!isValidUserId(helpseekerId)) return res.redirect("/login");

  const userData = await userRepository.getName_Number(helpseekerId);
  if (!userData) return res.redirect("/login");

  const requests = await reqRepository.getRequestByUserID(helpseekerId);
  if (!requests) throw new NotFoundError("Requests");
  return res.render("HelpSeekeRequest", { userData, requests });
};

const getName_Number = async (_id) => userRepository.getName_Number(_id);

const acceptOffer = async (req, res) => {
  const { requestID, offerID, bool } = req.body;
  const helpseekerId = getParameter(req, "helpseekerID");
  if (!isValidUserId(helpseekerId)) return res.redirect("/login");

  if (!["0", "1"].includes(bool)) return res.sendStatus(400);
  const result = await require("../../marketplace").resolveOffer(
    helpseekerId,
    requestID,
    offerID,
    bool === "0",
  );
  if (result !== 200) return res.sendStatus(result);
  return res.redirect("/home/offers");
};

module.exports = {
  user_post,
  getSignup,
  getLogin,
  logout,
  post_Login,
  getName_Number,
  getUserPage,
  saveParameter,
  getParameter,
  getRequests,
  getProfile,
  getOffers,
  acceptOffer,
};
