import { INestApplication } from "@nestjs/common";
import { randomBytes } from "node:crypto";
import request from "supertest";
import { Role } from "../../src/database/models";

/** Requests an access token for a test role; replace with a fixture-backed implementation when the real database is available. */
export async function getAuthToken(
  app: INestApplication,
  role: Role,
): Promise<string> {
  const response = await request(app.getHttpServer())
    .post("/api/v1/auth/login")
    .send({
      email: `${role.toLowerCase()}-${randomBytes(4).toString("hex")}@example.test`,
      password: randomBytes(24).toString("base64url"),
    });
  if (response.status !== 200 || typeof response.body.accessToken !== "string") {
    throw new Error(
      `Test authentication failed for ${role}: HTTP ${response.status}`,
    );
  }
  return response.body.accessToken;
}
