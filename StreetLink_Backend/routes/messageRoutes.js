const router = require("express").Router();
const { auth } = require("../middleware/authMiddleware");
const { sendMessage, getMessages } = require("../controllers/messageController");

router.get("/", auth, getMessages);
router.post("/", auth, sendMessage);

module.exports = router;
