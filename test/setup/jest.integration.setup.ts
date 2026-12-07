import { config } from "dotenv";
import { assertTestDatabaseUrl } from "../helpers/test-db";

config({ path: ".env.test", override: false, quiet: true });
assertTestDatabaseUrl(process.env.DATABASE_URL);
