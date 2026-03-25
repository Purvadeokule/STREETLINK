const db = require("../config/db");

exports.createUser = (user, cb) => {
  db.query("INSERT INTO users SET ?", user, cb);
};

exports.findByEmail = (email, cb) => {
  db.query("SELECT * FROM users WHERE email=?", [email], cb);
};
