// DTO du profil collaborateur : profils métier et CV
import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { Trim } from '../../common/utils.js';

// PUT /profile/job-profiles : liste ordonnée (le premier est le titre affiché)
export class SetJobProfilesDto {
  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(5) @ArrayUnique()
  @Trim() @IsString({ each: true }) @IsNotEmpty({ each: true }) @MaxLength(80, { each: true })
  titles!: string[];
}

// Une expérience du CV. Dates au format "AAAA-MM" (mois et année)
export class ExperienceDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(120)
  name!: string;

  @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'startDate doit être au format AAAA-MM' })
  startDate!: string;

  // Absent = expérience en cours
  @IsOptional() @Matches(/^\d{4}-(0[1-9]|1[0-2])$/, { message: 'endDate doit être au format AAAA-MM' })
  endDate?: string;

  @IsOptional() @Trim() @IsString() @MaxLength(1000)
  activity?: string;
}

// Une compétence du CV avec la fonction exercée
export class CvSkillDto {
  @IsInt()
  skillId!: number;

  @Trim() @IsString() @IsNotEmpty() @MaxLength(100)
  functionSkill!: string;
}

// PUT /profile/cv : remplace tout le CV
export class SaveCvDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(100)
  function!: string;

  @IsOptional() @Trim() @IsString() @MaxLength(2000)
  biography?: string;

  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => ExperienceDto)
  experiences!: ExperienceDto[];

  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => CvSkillDto)
  skills!: CvSkillDto[];
}
