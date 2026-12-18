const mongoose = require("mongoose");
const Request = require("./module/reuqestsSchema/request");
const Assignment = require("./module/techRequest/tecReqeust");
const Offer = require("./module/offersSchema/offer");
const Technician = require("./module/technicalDataSchema/techincal");

// All competing writes touch the parent request so MongoDB retries stale snapshots.
function transaction(work) {
  return mongoose.connection.transaction(work);
}

exports.resolveOffer = (helpseekerId, requestID, offerID, accept) =>
  transaction(async () => {
    const request = await Request.findOne({ _id: requestID, helpseekerId });
    if (!request) return 403;
    if (request.status !== "pending") return 409;
    const offer = await Offer.findOne({ _id: offerID, requestID });
    if (!offer) return 404;
    if (offer.status !== "pending") return 409;
    offer.status = accept ? "approved" : "rejected";
    await offer.save();
    if (accept) {
      request.status = "approved";
      await Offer.updateMany(
        { requestID, status: "pending" },
        { $set: { status: "rejected" } },
      );
    }
    request.increment();
    await request.save();
    return 200;
  });

exports.submit = (technicalID, { requestID, bid, comments }) =>
  transaction(async () => {
    const request = await Request.findOne({
      _id: requestID,
      status: "pending",
    });
    if (!request || !(await Assignment.exists({ technicalID, requestID })))
      return { status: 404 };
    if (await Offer.exists({ technicalID, requestID })) return { status: 409 };
    request.increment();
    await request.save();
    const offer = await Offer.create({ requestID, technicalID, bid, comments });
    return { customer: request.helpseekerId, offer };
  });

exports.saveRequest = (helpseekerId, id, data) =>
  transaction(async () => {
    let request;
    if (id) {
      request = await Request.findOne({ _id: id, helpseekerId });
      if (!request) return { status: 404 };
      if (request.status !== "pending") return { status: 409 };
      if (request.category === data.category) {
        request.set(data);
        await request.save();
        return { request, technicians: [] };
      }
      if (await Offer.exists({ requestID: id })) return { status: 409 };
      await Assignment.deleteMany({ requestID: id });
      request.set(data);
    } else request = new Request({ ...data, helpseekerId });
    await request.save();
    const technicians = await Technician.find({ category: data.category });
    if (technicians.length)
      await Assignment.insertMany(
        technicians.map((t) => ({ technicalID: t.id, requestID: request.id })),
      );
    return { request, technicians };
  });

exports.remove = (helpseekerId, id) =>
  transaction(async () => {
    const request = await Request.findOneAndDelete({
      _id: id,
      helpseekerId,
      status: "pending",
    });
    if (!request) return 404;
    await Assignment.deleteMany({ requestID: id });
    await Offer.deleteMany({ requestID: id });
    return 200;
  });
