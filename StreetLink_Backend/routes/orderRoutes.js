const router = require("express").Router();
const { auth } = require("../middleware/authMiddleware");
const { placeOrder, getOrders, updateOrderStatus } = require("../controllers/orderController");

router.post("/", auth, placeOrder);
router.get("/", auth, getOrders);
router.patch("/:id/status", auth, updateOrderStatus);

module.exports = router;
