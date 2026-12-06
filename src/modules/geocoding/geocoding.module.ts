import { Controller, Get, Inject, Module, Query } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiProperty,
  ApiPropertyOptional,
  ApiTags,
} from "@nestjs/swagger";
import { IsString, Length } from "class-validator";
import { ApiErrors, Trim } from "../../common/http";
import { Operation } from "../../common/openapi";
import { SETTINGS, Settings } from "../../config/settings";
import {
  GEOCODER,
  Geocoder,
  Nominatim,
} from "../../infrastructure/geocoding/nominatim";
import { Roles, writers } from "../auth/access";

class GeocodeQuery {
  @ApiProperty({ example: "Jifna", minLength: 3, maxLength: 120 })
  @Trim()
  @IsString()
  @Length(3, 120)
  q!: string;
}

class CandidateView {
  @ApiProperty() displayName!: string;
  @ApiProperty() latitude!: number;
  @ApiProperty() longitude!: number;
}

class GeocodeView {
  @ApiProperty() available!: boolean;
  @ApiProperty() attribution!: string;
  @ApiProperty({ type: [CandidateView] }) candidates!: CandidateView[];
  @ApiPropertyOptional({
    enum: [
      "disabled",
      "busy",
      "provider_unavailable",
      "rate_limited",
      "invalid_response",
    ],
  })
  reason?: string;
}

@ApiTags("Geocoding")
@ApiBearerAuth()
@ApiErrors(400, 401, 403, 429, 500)
@Roles(...writers)
@Controller("geocoding")
class GeocodingController {
  constructor(@Inject(GEOCODER) private readonly provider: Geocoder) {}

  @Get("candidates")
  @Operation(
    "Suggest coordinates for a one-off place lookup. An unavailable provider returns an empty result",
    "ADMIN or EDITOR",
  )
  @ApiOkResponse({ type: GeocodeView })
  lookup(@Query() query: GeocodeQuery) {
    return this.provider.lookup(query.q);
  }
}

@Module({
  controllers: [GeocodingController],
  providers: [
    {
      provide: GEOCODER,
      inject: [SETTINGS],
      useFactory: (settings: Settings) => new Nominatim(settings),
    },
  ],
})
export class GeocodingModule {}
