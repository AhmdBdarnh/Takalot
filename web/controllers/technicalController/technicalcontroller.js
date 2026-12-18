const techRepository = require("../../repository/technicalReoistory/technicalRepos");
const offerRepository = require("../../repository/offerRepository/offerRepos");
const requestRepository = require("../../repository/requestRepostiory/requesRepos");
const userRepository = require("../../repository/userRepository/userRepos");
const techReqRepository = require("../../repository/techRequestRepo/techRequestRepos");

const { getParameter } = require("../usersController/usersControllers");
const { NotFoundError, BadRequsetError } = require("../../errors/err");

const isValidTechnicalId = (id) =>
  typeof id === "string" && /^[a-f\d]{24}$/i.test(id);

const getOffersPage = async (req, res) => {
  const technicalID = getParameter(req, "technicalId");
  if (!isValidTechnicalId(technicalID)) return res.redirect("/login");
  const { requestTech, helpseekers, requestUser, offers } =
    await techReqRepository.getData(technicalID);
  res.render("techOffersPage", {
    requestTech,
    helpseekers,
    requestUser,
    offers,
    technicalID,
  });
};

// add new offer
const addOffer = async (req, res) => {
  const technicalID = getParameter(req, "technicalId");
  if (!isValidTechnicalId(technicalID)) return res.redirect("/login");
  const { requestID, bid, comments } = req.body;
  if (
    !["string", "number"].includes(typeof bid) ||
    !Number.isFinite(Number(bid)) ||
    Number(bid) <= 0 ||
    Number(bid) > 100000 ||
    typeof comments !== "string" ||
    comments.length > 3000
  )
    return res.status(400).send("Invalid offer.");
  const result = await require("../../marketplace").submit(
    technicalID,
    req.body,
  );
  if (result.status) return res.sendStatus(result.status);
  require("../../io").sendNotificationToUser(result.customer, "newOffer", {
    bid: result.offer.bid,
    comments: result.offer.comments,
  });
  return res.redirect("/tech/offers");
};

// update offer
const update_offer = async (req, res) => {
  const technicalID = getParameter(req, "technicalId");
  if (!isValidTechnicalId(technicalID)) return res.redirect("/login");
  const { offerID, bid, comments } = req.body;
  if (
    !["string", "number"].includes(typeof bid) ||
    !Number.isFinite(Number(bid)) ||
    Number(bid) <= 0 ||
    Number(bid) > 100000 ||
    typeof comments !== "string" ||
    comments.length > 3000
  )
    return res.status(400).send("Invalid offer.");
  const offer = await offerRepository.getOfferById(offerID);
  if (
    !offer ||
    offer.status !== "pending" ||
    offer.technicalID.toString() !== technicalID
  ) {
    return res.status(404).send("Offer not found.");
  }
  const new_Offer = await offerRepository.udpateTecOffer(offerID, {
    bid,
    comments,
  });
  if (!new_Offer) throw new BadRequsetError(`Technical implement is not true`);
  return res.redirect("/tech/offers");
};

const ignoreOffer = async (req, res) => {
  const technicalID = getParameter(req, "technicalId");
  if (!isValidTechnicalId(technicalID)) return res.redirect("/login");
  const { ignoreID } = req.body;
  if (
    (await offerRepository.getOffersByTechID(technicalID)).some(
      (o) => o.requestID.toString() === ignoreID,
    )
  )
    return res.sendStatus(409);
  const ignore = await techReqRepository.deletebyReqIdTechId(
    ignoreID,
    technicalID,
  );
  if (!ignore || ignore.length === 0)
    throw new NotFoundError("request not fonud");

  res.status(200).redirect("/techhome/request");
};

const deleteOffer = async (req, res) => {
  try {
    const technicalID = getParameter(req, "technicalId");
    if (!isValidTechnicalId(technicalID)) return res.redirect("/login");
    const { offerID } = req.body;
    const offer = await offerRepository.getOfferById(offerID);
    if (
      !offer ||
      offer.status !== "pending" ||
      offer.technicalID.toString() !== technicalID
    ) {
      return res.status(404).send("Offer not found.");
    }
    const deletedReq = await offerRepository.deleteOffer(offerID);
    if (!deletedReq) throw new BadRequsetError(`error delete offer`);
    return res.redirect("/tech/offers");
  } catch (error) {
    throw error;
  }
};

//
const getrequestspage = async (req, res) => {
  try {
    const technicalID = getParameter(req, "technicalId");
    if (!isValidTechnicalId(technicalID)) return res.redirect("/login");
    const techRequests = await techReqRepository.getReqById(technicalID);
    const existingOffers = await offerRepository.getOffersByTechID(technicalID);
    const offeredRequestIds = new Set(
      existingOffers.map((offer) => offer.requestID.toString()),
    );

    let requests = [];
    for (const request of techRequests) {
      const requestID = request.requestID;
      const result = await requestRepository.getReqById(requestID);
      if (
        result &&
        result.status === "pending" &&
        !offeredRequestIds.has(result._id.toString())
      ) {
        requests.push(result);
      }
    }
    let helpseekers = (
      await Promise.all(
        requests.map((request) =>
          userRepository.getUserByID(request.helpseekerId),
        ),
      )
    ).filter(Boolean);

    const query =
      typeof req.query.query === "string"
        ? req.query.query.trim().toLowerCase()
        : "";
    if (query) {
      const matchingUserIds = new Set(
        helpseekers
          .filter((user) => user.fullName.toLowerCase().includes(query))
          .map((user) => user._id.toString()),
      );
      requests = requests.filter((request) =>
        matchingUserIds.has(request.helpseekerId.toString()),
      );
      helpseekers = helpseekers.filter((user) =>
        matchingUserIds.has(user._id.toString()),
      );
    }

    return res.render("technicalRequests", {
      requests,
      helpseekers,
      technicalID,
    });
  } catch (err) {
    throw err;
  }
};

// get profile
const gettechincalprofile = async (req, res) => {
  if (!isValidTechnicalId(getParameter(req, "technicalId"))) {
    return res.redirect("/login");
  }
  const user = await techRepository.getTechincalById(req.session.technicalId);
  res.render("techincalprofile", { user });
};

// get signup page
const getSignup = async (req, res) => {
  res.render("techSingup");
};

const getTechPage = async (req, res) => {
  try {
    const technicalID = getParameter(req, "technicalId"); // Make sure to retrieve the correct technical ID
    if (!isValidTechnicalId(technicalID)) return res.redirect("/login");

    const assignedRequests = await techReqRepository.getReqById(technicalID);
    const requestRecords = await Promise.all(
      assignedRequests.map((assignment) =>
        requestRepository.getReqById(assignment.requestID),
      ),
    );
    const activeRequestsCount = requestRecords.filter(
      (request) => request && request.status === "pending",
    ).length;

    // Calculate revenue from the last month
    const revenueLastMonth =
      await offerRepository.calculateRevenueLastMonth(technicalID);

    // Calculate the number of approved offers for the current week
    const approvedOffersCurrentWeek =
      await offerRepository.calculateApprovedOffersCurrentWeek(technicalID);

    // Retrieve the last five offers
    let lastFiveOffers = await offerRepository.getAnyFiveOffers(technicalID);

    // Fetch details for each request associated with the offers, including the help seeker's name
    lastFiveOffers = await Promise.all(
      lastFiveOffers.map(async (offer) => {
        const requestDetails = await requestRepository.getRequestDetailsById(
          offer.requestID,
        ); // Fetch additional request details
        const helpSeekerId = await requestRepository.getHelpSeekerIdByRequestId(
          offer.requestID,
        );
        // Assuming requestDetails includes a helpseekerId field
        let helpSeekerName = "Name not found"; // Default value if the help seeker's name can't be found
        helpSeekerName =
          (await userRepository.getUserFullName(helpSeekerId)) ||
          "Name not found";

        // }

        return {
          ...offer,
          requestDetails: requestDetails || "Details not found",
          helpSeekerName,
        };
      }),
    );
    // Render the template with the necessary data
    res.render("technical_index", {
      revenueLastMonth,
      approvedOffersCurrentWeek,
      activeRequestsCount,
      lastFiveOffers,
      technicalID,
    });
  } catch (err) {
    console.error("Error in getTechPage:", err);
    throw err;
  }
};

// add new Technical to db
const techincal_post = async (req, res) => {
  try {
    const allowedCategories = ["pip", "power socket", "door handlers"];
    const submittedCategories = Array.isArray(req.body.category)
      ? req.body.category
      : [req.body.category];
    const categories = [
      ...new Set(
        submittedCategories
          .filter((category) => typeof category === "string")
          .map((category) => category.trim())
          .filter((category) => allowedCategories.includes(category)),
      ),
    ];
    if (categories.length === 0) {
      return res.status(400).send("Select at least one service category.");
    }

    await require("mongoose").connection.transaction(async () => {
      const new_Tech = await techRepository.addTechincal({
        ...Object.fromEntries(
          [
            "userName",
            "password",
            "fullName",
            "address",
            "phoneNumber",
            "yearsOfExperience",
            "qualifications",
            "email",
          ].map((key) => [key, req.body[key]]),
        ),
        ratingAverage: 0,
        category: categories,
      });
      if (!new_Tech)
        throw new BadRequsetError(`Technical implement is not true`);

      const matchingRequests = await requestRepository.gettAllReq({
        status: "pending",
        category: { $in: categories },
      });
      if (!matchingRequests)
        throw new BadRequsetError("Could not load open requests");

      const Assignment = require("../../module/techRequest/tecReqeust");
      if (matchingRequests.length)
        await Assignment.insertMany(
          matchingRequests.map((r) => ({
            requestID: r.id,
            technicalID: new_Tech.id,
          })),
        );
    });
    return res.redirect("/login?role=technical");
  } catch (err) {
    throw err;
  }
};

// get all Technical in db

// update Technical

// delete Technical

// get all Technical in db

module.exports = {
  techincal_post,
  getTechPage,
  deleteOffer,
  getSignup,
  getrequestspage,
  gettechincalprofile,
  addOffer,
  getOffersPage,
  update_offer,
  ignoreOffer,
};
