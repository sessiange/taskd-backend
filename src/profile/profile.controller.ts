// Routes du profil collaborateur
import { Body, Controller, Get, Put, UseGuards } from '@nestjs/common';
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../common/auth-user.js';
import { ProfileService } from './profile.service.js';
import { SaveCvDto, SetJobProfilesDto } from './dto/profile.dto.js';

@Controller('profile')
@UseGuards(AuthGuard, RolesGuard)
@Roles('COLLABORATOR') // Réservé aux collaborateurs
export class ProfileController {
  constructor(private readonly profile: ProfileService) {}

  // GET /profile/me : profil métier + CV + indicateur de complétude
  @Get('me')
  getMine(@CurrentUser() user: AuthUser) {
    return this.profile.getMine(user.userId);
  }

  // PUT /profile/job-profiles : remplace les profils métier
  @Put('job-profiles')
  setJobProfiles(@CurrentUser() user: AuthUser, @Body() dto: SetJobProfilesDto) {
    return this.profile.setJobProfiles(user.userId, dto);
  }

  // PUT /profile/cv : crée ou remplace le CV
  @Put('cv')
  saveCv(@CurrentUser() user: AuthUser, @Body() dto: SaveCvDto) {
    return this.profile.saveCv(user.userId, dto);
  }
}
