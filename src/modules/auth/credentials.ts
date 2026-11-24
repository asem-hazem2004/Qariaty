import { BadRequestException } from "@nestjs/common";
import * as bcrypt from "bcrypt";

export function validatePassword(password: string): void {
  if (password.length < 12 || Buffer.byteLength(password, "utf8") > 72) {
    throw new BadRequestException(
      "Password must be at least 12 characters and at most 72 UTF-8 bytes",
    );
  }
}

export async function hashPassword(
  password: string,
  rounds: number,
): Promise<string> {
  validatePassword(password);
  return bcrypt.hash(password, rounds);
}
