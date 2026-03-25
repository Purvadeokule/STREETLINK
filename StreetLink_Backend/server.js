require("dotenv").config();

const { app, ensureDatabaseReady } = require("./app");

const PORT = process.env.PORT || 5000;

ensureDatabaseReady()
  .then(() => {
    app.listen(PORT, () => {
      console.log(`Server running on port ${PORT}`);
    });
  })
  .catch((error) => {
    console.error("Failed to start server", error);
    process.exit(1);
  });
