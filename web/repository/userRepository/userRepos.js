const { hashPassword, verifyPassword } = require("../../security/passwords");
const User = require("../../module/helpSekeerSchema/helpseeker");

const getUserByID = async (id) => {
  try {
    const user = await User.findById(id);
    return user;
  } catch {
    return false;
  }
};

const addUser = async (userData) => {
  try {
    const newUser = new User({ ...userData, password: await hashPassword(userData.password) });
    await newUser.save();
    return newUser;
  } catch (error) {
    console.error("User database operation failed.");
    throw error;
  }
};

const udpateUser = async (id, newData) => {
  try {
    const user = await User.findByIdAndUpdate(id, newData);
    return user;
  } catch (error) {
    console.error("User database operation failed.");
    throw error;
  }
};

const deleteUser = async (id) => {
  try {
    const user = await User.findByIdAndDelete(id);
    return user;
  } catch (error) {
    console.error("User database operation failed.");
    throw error;
  }
};

const gettAllUsers = async (id) => {
  try {
    const users = await User.find();
    return users;
  } catch (error) {
    console.error("User database operation failed.");
    throw error;
  }
};

const checkUser = async (userName, password) => {
  try {
    let isMatch = false;
    const user = await User.findOne({ userName }).select("+password");
    if (!user) {
      return false;
    }
    if (await verifyPassword(password, user.password)) {
      isMatch = true;
    } else {
      isMatch = false;
    }
    return { isMatch, userId: user._id };
  } catch (error) {
    console.error("Authentication database operation failed.");
    throw error;
  }
};

const getName_Number = async (_id) => {
  try {
    const user = await User.findById(_id);
    if (!user) return null;
    return { fullName: user.fullName, phoneNumber: user.phoneNumber };
  } catch (error) {
    throw error;
  }
};

async function getUserFullName(userId) {
  try {
    const user = await User.findById(userId).exec(); // Use User model to find user by ID
    if (!user) {
      console.log("User not found");
      return null; // Or throw an error depending on your error handling strategy
    }
    return user.fullName; // Return the full name of the user
  } catch (error) {
    console.error("Error fetching user:", error);
    throw error; // Or handle it more gracefully depending on your application's needs
  }
}

module.exports = {
  getUserByID,
  addUser,
  udpateUser,
  deleteUser,
  gettAllUsers,
  checkUser,
  getName_Number,
  getUserFullName,
};
