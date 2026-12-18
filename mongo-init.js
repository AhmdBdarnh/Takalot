db.getSiblingDB("takalot").createUser({
  user: "marketplace",
  pwd: process.env.MONGO_PASSWORD,
  roles: [{role: "readWrite", db: "takalot"}]
});
