// Service des pièces jointes d'une tâche (stockage sur le disque du serveur)
import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException, StreamableFile } from '@nestjs/common';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { randomUUID } from 'node:crypto';
import { extname, join } from 'node:path';
import { PrismaService } from '../prisma/prisma.service.js';

// Dossier de stockage (modifiable avec la variable UPLOAD_DIR)
const UPLOAD_DIR = process.env['UPLOAD_DIR'] ?? 'uploads';
export const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 Mo
const MAX_FILES_PER_TASK = 10;

// Types de fichiers acceptés
const ALLOWED_TYPES = [
  'application/pdf',
  'image/png', 'image/jpeg', 'image/webp',
  'text/plain',
  'application/zip',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel',
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.openxmlformats-officedocument.presentationml.presentation',
];

// Forme du fichier reçu de multer (stockage en mémoire)
export interface UploadedFileData {
  originalname: string;
  mimetype: string;
  size: number;
  buffer: Buffer;
}

@Injectable()
export class FilesService {
  constructor(private readonly prisma: PrismaService) {}

  // Charge la tâche et indique si l'utilisateur en est le propriétaire
  private async getTask(userId: number, taskId: number) {
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      select: { id: true, status: true, offer: { select: { delegatorId: true } } },
    });
    if (!task) throw new NotFoundException('Tâche introuvable');
    return { task, isOwner: task.offer.delegatorId === userId };
  }

  // Ajoute un fichier à une tâche (propriétaire uniquement)
  async upload(userId: number, taskId: number, file: UploadedFileData | undefined) {
    if (!file) throw new BadRequestException('Aucun fichier reçu (champ "file")');
    if (!ALLOWED_TYPES.includes(file.mimetype)) throw new BadRequestException(`Type de fichier non autorisé : ${file.mimetype}`);

    const { task, isOwner } = await this.getTask(userId, taskId);
    if (!isOwner) throw new ForbiddenException('Seul le délégueur peut ajouter des pièces jointes');
    if (task.status === 'CANCELLED' || task.status === 'CLOSED') throw new ConflictException('Cette tâche est terminée');
    if ((await this.prisma.file.count({ where: { taskId } })) >= MAX_FILES_PER_TASK) {
      throw new ConflictException(`Maximum ${MAX_FILES_PER_TASK} fichiers par tâche`);
    }

    // Nom aléatoire sur le disque (jamais le nom d'origine : évite collisions et chemins dangereux)
    const diskName = `${randomUUID()}${extname(file.originalname).toLowerCase().slice(0, 10)}`;
    await mkdir(UPLOAD_DIR, { recursive: true });
    await writeFile(join(UPLOAD_DIR, diskName), file.buffer);

    return this.prisma.file.create({
      data: { taskId, name: file.originalname, type: file.mimetype, size: file.size, path: diskName },
      select: { id: true, name: true, type: true, size: true, createdAt: true },
    });
  }

  // Liste les fichiers d'une tâche (propriétaire, ou tout le monde si la tâche n'est plus un brouillon)
  async list(userId: number, taskId: number) {
    const { task, isOwner } = await this.getTask(userId, taskId);
    if (!isOwner && task.status === 'DRAFT') throw new NotFoundException('Tâche introuvable');
    return this.prisma.file.findMany({
      where: { taskId },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, type: true, size: true, createdAt: true },
    });
  }

  // Télécharge un fichier
  async download(userId: number, fileId: number): Promise<StreamableFile> {
    const file = await this.prisma.file.findUnique({ where: { id: fileId } });
    if (!file || file.taskId === null) throw new NotFoundException('Fichier introuvable');

    // Mêmes règles de visibilité que la liste
    const { task, isOwner } = await this.getTask(userId, file.taskId);
    if (!isOwner && task.status === 'DRAFT') throw new NotFoundException('Fichier introuvable');

    const fullPath = join(UPLOAD_DIR, file.path);
    if (!existsSync(fullPath)) throw new NotFoundException('Fichier absent du serveur');

    return new StreamableFile(createReadStream(fullPath), {
      type: file.type,
      // encodeURIComponent protège les accents et espaces du nom d'origine
      disposition: `attachment; filename*=UTF-8''${encodeURIComponent(file.name)}`,
      length: file.size,
    });
  }

  // Supprime un fichier (propriétaire uniquement)
  async remove(userId: number, fileId: number): Promise<void> {
    const file = await this.prisma.file.findUnique({ where: { id: fileId } });
    if (!file || file.taskId === null) throw new NotFoundException('Fichier introuvable');
    const { isOwner } = await this.getTask(userId, file.taskId);
    if (!isOwner) throw new ForbiddenException("Ce fichier ne vous appartient pas");

    await this.prisma.file.delete({ where: { id: fileId } });
    // On supprime aussi le fichier du disque (erreur ignorée s'il n'existe plus)
    await unlink(join(UPLOAD_DIR, file.path)).catch(() => undefined);
  }
}
