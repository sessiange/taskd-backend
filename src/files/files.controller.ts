// Routes des pièces jointes
import {
  Controller, Delete, Get, HttpCode, Param, ParseIntPipe, Post, StreamableFile, UploadedFile, UseGuards, UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AuthGuard } from '../auth/auth.guard.js';
import { RolesGuard } from '../auth/roles.guard.js';
import { Roles } from '../auth/roles.decorator.js';
import { CurrentUser } from '../auth/current-user.decorator.js';
import type { AuthUser } from '../common/auth-user.js';
import { FilesService, MAX_FILE_SIZE } from './files.service.js';
import type { UploadedFileData } from './files.service.js';

@Controller()
@UseGuards(AuthGuard, RolesGuard)
export class FilesController {
  constructor(private readonly files: FilesService) {}

  // POST /tasks/:taskId/files : envoi (multipart/form-data, champ "file")
  @Post('tasks/:taskId/files')
  @Roles('DELEGATOR')
  @UseInterceptors(FileInterceptor('file', { limits: { fileSize: MAX_FILE_SIZE } }))
  upload(
    @CurrentUser() user: AuthUser,
    @Param('taskId', ParseIntPipe) taskId: number,
    @UploadedFile() file: UploadedFileData | undefined,
  ) {
    return this.files.upload(user.userId, taskId, file);
  }

  // GET /tasks/:taskId/files : liste
  @Get('tasks/:taskId/files')
  list(@CurrentUser() user: AuthUser, @Param('taskId', ParseIntPipe) taskId: number) {
    return this.files.list(user.userId, taskId);
  }

  // GET /files/:id/download : téléchargement (le front doit envoyer le jeton, donc fetch + blob)
  @Get('files/:id/download')
  download(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number): Promise<StreamableFile> {
    return this.files.download(user.userId, id);
  }

  // DELETE /files/:id : suppression (204)
  @Delete('files/:id')
  @Roles('DELEGATOR')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('id', ParseIntPipe) id: number) {
    return this.files.remove(user.userId, id);
  }
}
