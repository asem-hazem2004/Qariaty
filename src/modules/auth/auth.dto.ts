import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform } from "class-transformer";
import {
  IsBoolean,
  IsEmail,
  IsEnum,
  IsString,
  Length,
  MaxLength,
} from "class-validator";
import { Role } from "../../database/models";
import { WhenProvided } from "../../common/http";

export class LoginDto {
  @ApiProperty({
    example: "editor@example.org",
    format: "email",
    maxLength: 254,
  })
  @Transform(({ value }) =>
    typeof value === "string" ? value.trim().toLowerCase() : value,
  )
  @IsEmail()
  @MaxLength(254)
  email!: string;

  @ApiProperty({
    format: "password",
    minLength: 12,
    maxLength: 72,
    writeOnly: true,
    description: "Between 12 characters and 72 UTF-8 bytes.",
  })
  @IsString()
  @Length(12, 72)
  password!: string;
}

export class CreateAccountDto extends LoginDto {
  @ApiProperty({ enum: Role, example: Role.EDITOR })
  @IsEnum(Role)
  role!: Role;
}

export class UpdateAccountDto {
  @ApiPropertyOptional({ enum: Role })
  @WhenProvided()
  @IsEnum(Role)
  role?: Role;

  @ApiPropertyOptional({
    description: "Deactivation blocks existing tokens immediately.",
  })
  @WhenProvided()
  @IsBoolean()
  active?: boolean;
}

export class AccountView {
  @ApiProperty({ format: "uuid" }) id!: string;
  @ApiProperty({ format: "email" }) email!: string;
  @ApiProperty({ enum: Role }) role!: Role;
  @ApiProperty() active!: boolean;
  @ApiProperty() createdAt!: Date;
  @ApiProperty() updatedAt!: Date;
}

export class TokenView {
  @ApiProperty({ description: "Send only in the Authorization bearer header." })
  accessToken!: string;
  @ApiProperty({ example: "Bearer" }) tokenType!: string;
  @ApiProperty({ example: 900 }) expiresIn!: number;
}
