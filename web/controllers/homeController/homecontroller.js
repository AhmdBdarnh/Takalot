exports.getHomePage = (req, res) =>
  res.redirect(
    req.session.technicalId
      ? "/home/technical"
      : req.session.helpseekerID
        ? "/home/helpseeker"
        : "/login",
  );
