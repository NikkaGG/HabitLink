import "dotenv/config";
import { migrate, close } from "../src/server/db";
migrate().finally(close);
