const db = require("../config/db");

exports.createOrder = (order, cb) => {
  db.query("INSERT INTO orders SET ?", order, cb);
};

exports.getOrders = (cb) => {
  db.query("SELECT * FROM orders", cb);
};
