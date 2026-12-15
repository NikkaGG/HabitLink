import "dotenv/config";
import { close } from "../src/server/db";
import { tick } from "./reminders";
if (!process.env.DATABASE_URL || !process.env.BOT_TOKEN || !process.env.BOT_USERNAME)
  throw Error("Configure database and bot first");
tick()
  .catch(() => {
    console.error("Reminder worker failed");
    process.exitCode = 1;
  })
  .finally(close);
