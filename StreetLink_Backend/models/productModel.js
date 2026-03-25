const db = require("../config/db");

exports.addProduct = (product, cb) => {
  db.query("INSERT INTO products SET ?", product, cb);
};

exports.getProducts = (cb) => {
  db.query("SELECT * FROM products", cb);
};
