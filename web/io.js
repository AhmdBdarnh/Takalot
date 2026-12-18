const socketIO = require("socket.io");
let io;
function authorizedIds(session) {
  return [session?.helpseekerID, session?.technicalId].filter(
    (id) => typeof id === "string" && /^[a-f\d]{24}$/i.test(id),
  );
}
exports.authorizedIds = authorizedIds;
exports.init = (server, sessionMiddleware, origin) => {
  io = socketIO(server, {
    allowRequest: (req, done) =>
      done(
        null,
        req.headers.origin
          ? req.headers.origin === origin
          : req.headers["sec-fetch-site"] === "same-origin",
      ),
  });
  io.engine.use(sessionMiddleware);
  io.use((socket, next) =>
    authorizedIds(socket.request.session).length
      ? next()
      : next(new Error("Authentication required")),
  );
  io.on("connection", (socket) => {
    socket.join("session:" + socket.request.sessionID);
    const expiry = setTimeout(
      () => socket.disconnect(true),
      Math.max(1, socket.request.session.cookie.maxAge),
    );
    socket.once("disconnect", () => clearTimeout(expiry));
    for (const id of authorizedIds(socket.request.session))
      socket.join(`user:${id}`);
  });
  return io;
};
exports.revoke = (id) => io?.in("session:" + id).disconnectSockets(true);
exports.getIO = () => {
  if (!io) throw new Error("Socket.io not initialized");
  return io;
};
exports.sendNotificationToUser = (userId, event, message) => {
  if (io) io.to(`user:${userId}`).emit(event, message);
};
