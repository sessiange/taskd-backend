// DTO de la messagerie
import { IsInt, IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';
import { Trim } from '../../common/utils.js';

// POST /messages
export class SendMessageDto {
  @IsInt()
  receiverId!: number; // Destinataire

  @Trim() @IsString() @IsNotEmpty() @MaxLength(2000)
  content!: string;

  @IsOptional() @IsInt()
  taskId?: number; // Tâche concernée (facultatif)
}
