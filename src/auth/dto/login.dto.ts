// Données reçues à la connexion (POST /auth/login)
import { IsNotEmpty, IsString } from 'class-validator';
import { Trim } from '../../common/utils.js';

export class LoginDto {
  // Identifiant : adresse e-mail OU nom d'utilisateur
  @Trim() @IsString() @IsNotEmpty()
  identifier!: string;

  @IsString() @IsNotEmpty()
  password!: string;
}
