const db = require("../config/db");

exports.createPayment = (payment, cb) => {
  db.query("INSERT INTO payments SET ?", payment, cb);
};

exports.getPaymentByOrder = (orderId, cb) => {
  db.query("SELECT * FROM payments WHERE order_id=?", [orderId], cb);
};
