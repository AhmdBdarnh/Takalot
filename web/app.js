require("dotenv").config();
const express = require("express");
const userRout = require("./router/usersRouter/users");
const rqeRout = require("./router/requestsRouter/request");
const TechRout = require("./router/technicalRouter/technical");
const homeRout = require("./router/homePageRouter/home");
const singupRout = require("./router/signup/signup");
const uploadImageRouter = require("./router/flaskApiRouter/uploadImageRouter");
const path = require("path");
const http = require("http");
const session = require("express-session");
const crypto = require("crypto");
const MongoStore = require("connect-mongo").default;
const app = express();
const mongoose = require("mongoose");
const helmet = require("helmet");
const { rateLimit } = require("express-rate-limit");
app.disable("x-powered-by");
mongoose.set("transactionAsyncLocalStorage", true);
app.use((req, res, next) => {
  res.locals.nonce = crypto.randomBytes(18).toString("base64");
  next();
});
app.use(
  helmet({
    referrerPolicy: { policy: "same-origin" },
    contentSecurityPolicy: {
      directives: {
        "script-src": [
          "'self'",
          (req, res) => "'nonce-" + res.locals.nonce + "'",
        ],
        "upgrade-insecure-requests": null,
      },
    },
  }),
);
app.use(
  "/vendor/bootstrap",
  express.static(path.join(__dirname, "node_modules/bootstrap/dist")),
);
const morgan = require("morgan"); // Logging middleware

// Create an HTTP server
const server = http.createServer(app);

app.set("view engine", "ejs");
const { connectDB } = require("./db/dbconnect");
const io = require("./io");

// Constants
const port = process.env.PORT || 8000;

app.use(
  "/vendor/bootstrap-icons",
  express.static(path.join(__dirname, "node_modules/bootstrap-icons/font")),
);
app.use(
  "/vendor/simple-datatables",
  express.static(path.join(__dirname, "node_modules/simple-datatables/dist")),
);
app.use(express.static(path.join(__dirname, "public")));
// app.use(express.json({ limit: "32kb" }));
app.use(morgan(":method :status :response-time ms")); // Use morgan for logging

// Middleware
app.use(express.urlencoded({ extended: false, limit: "32kb" }));
app.use(express.json({ limit: "32kb" }));
app.set("trust proxy", process.env.TRUST_PROXY === "1" ? 1 : false);
app.use(
  ["/login", "/signup"],
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 100,
    standardHeaders: "draft-7",
    legacyHeaders: false,
  }),
);

app.get("/health", (req, res) => {
  const connected = mongoose.connection.readyState === 1;
  res
    .status(connected ? 200 : 503)
    .json({ status: connected ? "ok" : "unavailable" });
});

server.on("error", (error) => {
  if (error.code === "EADDRINUSE") {
    console.error(
      `Port ${port} is already in use. Stop the running app or change the PORT in .env.`,
    );
    process.exit(1);
  }
  throw error;
});

const startServer = async () => {
  const origin = new URL(process.env.APP_ORIGIN || "http://localhost:" + port);
  const api = new URL(
    process.env.PYTHON_API_URL || "http://localhost:5000/predict",
  );
  for (const url of [origin, api]) {
    if (
      !["http:", "https:"].includes(url.protocol) ||
      url.username ||
      url.password
    )
      throw Error("Invalid service URL");
  }
  if (
    process.env.NODE_ENV === "production" &&
    (origin.protocol !== "https:" || !process.env.APP_ORIGIN)
  )
    throw Error("HTTPS origin required");
  if (
    process.env.SESSION_SECRET &&
    process.env.SESSION_SECRET.trim().length < 32
  )
    throw Error("Session secret too short");
  if (!Number.isInteger(+port) || +port < 1 || +port > 65535)
    throw Error("Invalid port");
  const database = await connectDB();
  const isProduction = process.env.NODE_ENV === "production";
  const sessionSecret =
    process.env.SESSION_SECRET ||
    (!isProduction ? crypto.randomBytes(32).toString("hex") : null);

  if (isProduction && !sessionSecret) {
    throw new Error("SESSION_SECRET must be configured in production.");
  }
  if (isProduction && !process.env.PYTHON_API_URL) {
    throw new Error(
      "PYTHON_API_URL must point to the deployed classifier in production.",
    );
  }

  const sessionMiddleware = session({
    secret: sessionSecret,
    store: MongoStore.create({
      client: database.getClient(),
      dbName: database.name,
      collectionName: "sessions",
      ttl: 24 * 60 * 60,
      touchAfter: 6 * 60 * 60,
    }),
    resave: false,
    saveUninitialized: false,
    cookie: {
      httpOnly: true,
      sameSite: "lax",
      secure: isProduction || process.env.RENDER === "true",
      maxAge: 24 * 60 * 60 * 1000,
    },
  });
  app.use(sessionMiddleware);
  app.use((req, res, next) => {
    if (!["GET", "HEAD", "OPTIONS"].includes(req.method)) {
      const source = req.get("origin");
      const site = req.get("sec-fetch-site");
      const expected = origin.origin;
      if (site === "cross-site" || source !== expected) {
        return res.status(403).send("Cross-origin request blocked.");
      }
    }
    next();
  });

  app.use((req, res, next) => {
    res.set("Cache-Control", "no-store");
    if (req.method === "POST" && !req.is("multipart/form-data")) {
      if (!req.body || typeof req.body !== "object") return res.sendStatus(400);
      const required = {
        "/home/acceptoffer": ["offerID", "requestID"],
        "/tech/addoffer": ["requestID"],
        "/tech/updateoffer": ["offerID"],
        "/deleteoffer": ["offerID"],
        "/tech/deleteoffer": ["ignoreID"],
        "/request/update": ["requestID"],
        "/request/delete": ["requestID"],
      }[req.path.toLowerCase().replace(/\/$/, "")];
      if (required?.some((key) => !req.body[key])) return res.sendStatus(400);
      for (const key of ["requestID", "offerID", "ignoreID"]) {
        if (
          req.body?.[key] !== undefined &&
          (typeof req.body[key] !== "string" ||
            !/^[a-f0-9]{24}$/.test(req.body[key]))
        )
          return res.sendStatus(400);
      }
    }
    next();
  });
  app.post(
    ["/home/request", "/api/upload-image"],
    (req, res, next) =>
      req.session.helpseekerID ? next() : res.sendStatus(401),
    rateLimit({ windowMs: 60000, limit: 30 }),
  );
  app.post(["/signup/helpseeker", "/signup/technical"], (req, res, next) => {
    const fields = [
      "userName",
      "fullName",
      "address",
      "phoneNumber",
      "password",
    ];
    if (/technical\/?$/i.test(req.path))
      fields.push("yearsOfExperience", "qualifications", "email");
    if (
      fields.some(
        (k) =>
          typeof req.body?.[k] !== "string" ||
          !req.body[k].trim() ||
          req.body[k].length > 250,
      ) ||
      req.body.userName.length > 100 ||
      req.body.password.length < 8 ||
      req.body.password.length > 128 ||
      !/^\+?[0-9]{7,15}$/.test(req.body.phoneNumber) ||
      (fields.includes("email") &&
        !/^\d{1,2}$/.test(req.body.yearsOfExperience))
    )
      return res
        .status(400)
        .send("Check registration fields and use an 8-128 character password.");
    next();
  });
  app.use(userRout);
  app.use(rqeRout);
  app.use(TechRout);
  app.use(homeRout);
  app.use(singupRout);
  app.use("/api", uploadImageRouter);
  app.use((error, req, res, next) => {
    if (res.headersSent) return next(error);
    if (error.code === "LIMIT_FILE_SIZE")
      return res.status(413).send("Image exceeds 5 MB.");
    if (error.name === "MulterError" || error.status === 400)
      return res.sendStatus(400);
    if (error.code === "INVALID_IMAGE")
      return res.status(415).send("Unsupported image type.");
    if (error.code === 11000)
      return res.status(409).send("Account or offer already exists.");
    if (error.name === "ValidationError" || error.name === "CastError")
      return res.sendStatus(400);
    if ([400, 403, 404, 409, 413, 415].includes(error.status))
      return res.sendStatus(error.status);
    console.error("Request failed.");
    return res.status(500).send("Request failed.");
  });

  server.listen(port, () => {
    console.log(`Server listening on port ${port}`);
    io.init(server, sessionMiddleware, origin.origin);
  });
};

startServer().catch((error) => {
  console.error(
    "Application startup failed. Check local configuration and database availability.",
  );
  process.exit(1);
});

// Export the app and server for testing purposes (if needed)
module.exports = { app, server };
