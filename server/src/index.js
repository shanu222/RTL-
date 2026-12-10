import { config } from "./config.js";
import { store } from "./store.js";
import { createApp } from "./app.js";
import { startScheduler } from "./monitor.js";

await store.init();
const app = createApp();
startScheduler();
app.listen(config.port, "0.0.0.0", () => {
  console.log(`RTL Record Book API on :${config.port} · storage: ${config.databaseUrl ? "postgres" : "file"} · setup ${config.setupToken ? "ENABLED (remove SETUP_TOKEN after creating your account)" : "disabled"}`);
});
