const router = require("express").Router();
const { auth } = require("../middleware/authMiddleware");
const { pay, getPayments } = require("../controllers/paymentController");

router.post("/", auth, pay);
router.get("/", auth, getPayments);

module.exports = router;
