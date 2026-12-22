// DTO des quiz
import { ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsInt, IsNotEmpty, IsString, Max, MaxLength, Min, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { Trim } from '../../common/utils.js';

// Une option de réponse
export class QuizOptionDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(200)
  title!: string;

  @IsBoolean()
  isCorrect!: boolean;
}

// Une question (choix unique : exactement une bonne réponse)
export class QuizQuestionDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(500)
  statement!: string;

  @IsInt() @Min(5) @Max(600)
  duration!: number; // Durée en secondes

  @IsArray() @ArrayMinSize(2) @ArrayMaxSize(6) @ValidateNested({ each: true }) @Type(() => QuizOptionDto)
  options!: QuizOptionDto[];
}

// PUT /tasks/:taskId/quiz : crée ou remplace le quiz
export class SaveQuizDto {
  @Trim() @IsString() @IsNotEmpty() @MaxLength(120)
  title!: string;

  @IsArray() @ArrayMinSize(1) @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => QuizQuestionDto)
  questions!: QuizQuestionDto[];
}

// Une réponse du collaborateur
export class AnswerDto {
  @IsInt()
  questionId!: number;

  @IsInt()
  optionId!: number;
}

// POST /tasks/:taskId/quiz/submit
export class SubmitQuizDto {
  @IsArray() @ArrayMaxSize(30) @ValidateNested({ each: true }) @Type(() => AnswerDto)
  answers!: AnswerDto[];
}
