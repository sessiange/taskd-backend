// Données reçues à l'inscription (POST /auth/register)
import {
  ArrayMinSize,
  ArrayUnique,
  Equals,
  IsArray,
  IsBoolean,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';
import { Lowercase, Trim } from '../../common/utils.js';

export class RegisterDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(80)
  lastName!: string; // Nom

  @Trim() @IsString() @IsNotEmpty() @MaxLength(80)
  firstName!: string; // Prénom

  // Nom d'utilisateur : 3 à 30 caractères, lettres, chiffres, point, tiret, underscore
  @Trim() @IsString() @Matches(/^[A-Za-z0-9._-]{3,30}$/, {
    message: "Le nom d'utilisateur doit faire 3 à 30 caractères (lettres, chiffres, . _ -)",
  })
  username!: string;

  @Trim() @IsString() @IsNotEmpty() @MaxLength(100)
  profession!: string; // Profession

  // Téléphone : 8 à 15 chiffres, "+" et espaces autorisés
  @Trim() @IsString() @Matches(/^\+?[0-9 ]{8,15}$/, { message: 'Numéro de téléphone invalide' })
  phoneNumber!: string;

  @Lowercase() @IsEmail({}, { message: 'Adresse e-mail invalide' })
  email!: string;

  // Mot de passe : 8 caractères minimum avec majuscule, minuscule et chiffre
  @IsString() @MinLength(8) @MaxLength(72) // 72 = limite de bcrypt
  @Matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/, {
    message: 'Le mot de passe doit contenir une majuscule, une minuscule et un chiffre',
  })
  password!: string;

  @IsString()
  confirmPassword!: string; // Doit être identique au mot de passe (vérifié dans le service)

  // Rôles choisis : au moins un, sans doublon
  @IsArray() @ArrayMinSize(1) @ArrayUnique() @IsIn(['DELEGATOR', 'COLLABORATOR'], { each: true })
  roles!: ('DELEGATOR' | 'COLLABORATOR')[];

  // Les CGU doivent être acceptées
  @IsBoolean() @Equals(true, { message: 'Vous devez accepter les CGU' })
  acceptCgu!: boolean;
}
