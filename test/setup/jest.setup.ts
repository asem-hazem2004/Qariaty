import { existsSync } from "node:fs";
import { loadEnvFile } from "node:process";

process.env.NODE_ENV = "test";
if (existsSync(".env.test")) loadEnvFile(".env.test");
jest.setTimeout(30_000);
