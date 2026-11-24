import { applyDecorators, Type } from "@nestjs/common";
import {
  ApiExtraModels,
  ApiOkResponse,
  ApiOperation,
  getSchemaPath,
} from "@nestjs/swagger";

export function ApiPage(model: Type<unknown>) {
  return applyDecorators(
    ApiExtraModels(model),
    ApiOkResponse({
      schema: {
        type: "object",
        required: ["items", "page", "limit", "total"],
        properties: {
          items: { type: "array", items: { $ref: getSchemaPath(model) } },
          page: { type: "integer", example: 1 },
          limit: { type: "integer", example: 20 },
          total: { type: "integer", example: 1 },
        },
      },
    }),
  );
}

export const Operation = (
  summary: string,
  access = "Any authenticated account",
) => ApiOperation({ summary, description: "Access — " + access + "." });
