// Outils de test de Vitest (vi sert à créer des faux objets)
import { beforeEach, describe, expect, it, vi } from 'vitest';
// Erreurs HTTP et type de réponse de fichier
import { ConflictException, ForbiddenException, NotFoundException, StreamableFile } from '@nestjs/common';
// Sert à construire les mêmes chemins que le service (séparateur / ou \ selon le système)
import { join } from 'node:path';
// Classe testée et faux outils de fichiers remplacés plus bas
import { FilesService } from './files.service.js';
import { createReadStream, existsSync } from 'node:fs';
import { mkdir, unlink, writeFile } from 'node:fs/promises';

// Remplace le fichier Prisma : aucun accès à une vraie base
vi.mock('../prisma/prisma.service.js', () => ({ PrismaService: class {} }));
// Remplace le disque : aucun fichier n'est vraiment écrit, lu ou supprimé
vi.mock('node:fs', () => ({ createReadStream: vi.fn(), existsSync: vi.fn() }));
vi.mock('node:fs/promises', () => ({ mkdir: vi.fn(), unlink: vi.fn(), writeFile: vi.fn() }));
// Nom de fichier prévisible
vi.mock('node:crypto', () => ({ randomUUID: () => 'uuid-1' }));

// Remet les compteurs à zéro et les comportements par défaut avant chaque test
beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(existsSync).mockReturnValue(true);
  vi.mocked(createReadStream).mockReturnValue(Buffer.from('content') as never);
  vi.mocked(mkdir).mockResolvedValue(undefined);
  vi.mocked(writeFile).mockResolvedValue(undefined);
  vi.mocked(unlink).mockResolvedValue(undefined);
});

// Fichier reçu de multer
function upload(overrides: Record<string, unknown> = {}) {
  return { originalname: 'Report.pdf', mimetype: 'application/pdf', size: 1234, buffer: Buffer.from('data'), ...overrides };
}

// Enregistrement en base d'un fichier
function storedFile(overrides: Record<string, unknown> = {}) {
  return { id: 3, taskId: 5, name: 'résumé v1.pdf', type: 'application/pdf', size: 1234, path: 'uuid-1.pdf', ...overrides };
}

// Crée un service neuf avec une fausse base de données (le délégueur est l'utilisateur 1)
function setup() {
  const prisma = {
    task: { findUnique: vi.fn().mockResolvedValue({ id: 5, status: 'OPEN', offer: { delegatorId: 1 } }) },
    file: {
      count: vi.fn().mockResolvedValue(0),
      create: vi.fn().mockResolvedValue({ id: 3 }),
      findMany: vi.fn().mockResolvedValue([]),
      findUnique: vi.fn().mockResolvedValue(storedFile()),
      delete: vi.fn(),
    },
  };
  const service = new FilesService(prisma as never);
  return { service, prisma };
}

// Ajouter un fichier
describe('US-08 FilesService.upload', () => {
  it('Given no file, When uploading, Then the request is rejected', async () => {
    const { service } = setup();

    const result = service.upload(1, 5, undefined);

    await expect(result).rejects.toThrow('Aucun fichier reçu');
  });

  it('Given a forbidden file type, When uploading, Then the request is rejected with the type', async () => {
    const { service } = setup();

    const result = service.upload(1, 5, upload({ mimetype: 'application/x-msdownload' }));

    await expect(result).rejects.toThrow('Type de fichier non autorisé : application/x-msdownload');
  });

  it('Given an unknown task, When uploading, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue(null);

    const result = service.upload(1, 5, upload());

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given a user who is not the delegator, When uploading, Then access is forbidden', async () => {
    const { service } = setup();

    const result = service.upload(99, 5, upload());

    await expect(result).rejects.toThrow(ForbiddenException);
  });

  it('Given a cancelled task, When uploading, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue({ id: 5, status: 'CANCELLED', offer: { delegatorId: 1 } });

    const result = service.upload(1, 5, upload());

    await expect(result).rejects.toThrow('Cette tâche est terminée');
  });

  it('Given a closed task, When uploading, Then a conflict is raised', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue({ id: 5, status: 'CLOSED', offer: { delegatorId: 1 } });

    const result = service.upload(1, 5, upload());

    await expect(result).rejects.toThrow(ConflictException);
  });

  it('Given ten files already attached, When uploading, Then the limit is announced', async () => {
    const { service, prisma } = setup();
    prisma.file.count.mockResolvedValue(10);

    const result = service.upload(1, 5, upload());

    await expect(result).rejects.toThrow('Maximum 10 fichiers par tâche');
  });

  it('Given nine files already attached, When uploading, Then the tenth is accepted', async () => {
    const { service, prisma } = setup();
    prisma.file.count.mockResolvedValue(9);

    await service.upload(1, 5, upload());

    expect(prisma.file.create).toHaveBeenCalledTimes(1);
  });

  it('Given a valid file, When uploading, Then the folder is created if needed', async () => {
    const { service } = setup();

    await service.upload(1, 5, upload());

    expect(mkdir).toHaveBeenCalledWith('uploads', { recursive: true });
  });

  it('Given a valid file, When uploading, Then it is written on disk under a random name', async () => {
    const { service } = setup();
    const file = upload();

    await service.upload(1, 5, file);

    expect(writeFile).toHaveBeenCalledWith(join('uploads', 'uuid-1.pdf'), file.buffer);
  });

  it('Given an upper case extension, When uploading, Then the disk name uses lower case', async () => {
    const { service, prisma } = setup();

    await service.upload(1, 5, upload({ originalname: 'Report.PDF' }));

    expect(prisma.file.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ path: 'uuid-1.pdf' }) }),
    );
  });

  it('Given a very long extension, When uploading, Then it is cut to ten characters', async () => {
    const { service, prisma } = setup();

    await service.upload(1, 5, upload({ originalname: 'a.abcdefghijklmnop' }));

    expect(prisma.file.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ path: 'uuid-1.abcdefghi' }) }),
    );
  });

  it('Given a valid file, When uploading, Then the original name is stored for display', async () => {
    const { service, prisma } = setup();

    await service.upload(1, 5, upload());

    expect(prisma.file.create).toHaveBeenCalledWith({
      data: { taskId: 5, name: 'Report.pdf', type: 'application/pdf', size: 1234, path: 'uuid-1.pdf' },
      select: { id: true, name: true, type: true, size: true, createdAt: true },
    });
  });

  it('Given a valid file, When uploading, Then the created record is returned', async () => {
    const { service } = setup();

    const result = await service.upload(1, 5, upload());

    expect(result).toEqual({ id: 3 });
  });
});

// Lister les fichiers
describe('US-08 FilesService.list', () => {
  it('Given a draft task, When another user lists files, Then it is hidden', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue({ id: 5, status: 'DRAFT', offer: { delegatorId: 1 } });

    const result = service.list(99, 5);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given a draft task, When the owner lists files, Then they are returned', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue({ id: 5, status: 'DRAFT', offer: { delegatorId: 1 } });
    prisma.file.findMany.mockResolvedValue([{ id: 1 }]);

    const result = await service.list(1, 5);

    expect(result).toEqual([{ id: 1 }]);
  });

  it('Given a published task, When another user lists files, Then they are returned oldest first', async () => {
    const { service, prisma } = setup();

    await service.list(99, 5);

    expect(prisma.file.findMany).toHaveBeenCalledWith({
      where: { taskId: 5 },
      orderBy: { createdAt: 'asc' },
      select: { id: true, name: true, type: true, size: true, createdAt: true },
    });
  });
});

// Télécharger un fichier
describe('US-08 FilesService.download', () => {
  it('Given an unknown file, When downloading, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.file.findUnique.mockResolvedValue(null);

    const result = service.download(1, 3);

    await expect(result).rejects.toThrow('Fichier introuvable');
  });

  it('Given a file without task, When downloading, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.file.findUnique.mockResolvedValue(storedFile({ taskId: null }));

    const result = service.download(1, 3);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given a file of a draft task, When another user downloads it, Then it is hidden', async () => {
    const { service, prisma } = setup();
    prisma.task.findUnique.mockResolvedValue({ id: 5, status: 'DRAFT', offer: { delegatorId: 1 } });

    const result = service.download(99, 3);

    await expect(result).rejects.toThrow('Fichier introuvable');
  });

  it('Given a file missing on disk, When downloading, Then it is reported absent from the server', async () => {
    const { service } = setup();
    vi.mocked(existsSync).mockReturnValue(false);

    const result = service.download(1, 3);

    await expect(result).rejects.toThrow('Fichier absent du serveur');
  });

  it('Given a file on disk, When downloading, Then the stored path is opened', async () => {
    const { service } = setup();

    await service.download(1, 3);

    expect(createReadStream).toHaveBeenCalledWith(join('uploads', 'uuid-1.pdf'));
  });

  it('Given a file on disk, When downloading, Then a streamable file is returned', async () => {
    const { service } = setup();

    const result = await service.download(1, 3);

    expect(result).toBeInstanceOf(StreamableFile);
  });

  it('Given a name with accents and spaces, When downloading, Then the headers are encoded', async () => {
    const { service } = setup();

    const result = await service.download(1, 3);

    expect(result.getHeaders()).toEqual({
      type: 'application/pdf',
      disposition: "attachment; filename*=UTF-8''r%C3%A9sum%C3%A9%20v1.pdf",
      length: 1234,
    });
  });
});

// Supprimer un fichier
describe('US-08 FilesService.remove', () => {
  it('Given an unknown file, When removing, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.file.findUnique.mockResolvedValue(null);

    const result = service.remove(1, 3);

    await expect(result).rejects.toThrow('Fichier introuvable');
  });

  it('Given a file without task, When removing, Then it is reported not found', async () => {
    const { service, prisma } = setup();
    prisma.file.findUnique.mockResolvedValue(storedFile({ taskId: null }));

    const result = service.remove(1, 3);

    await expect(result).rejects.toThrow(NotFoundException);
  });

  it('Given a user who is not the delegator, When removing, Then access is forbidden', async () => {
    const { service } = setup();

    const result = service.remove(99, 3);

    await expect(result).rejects.toThrow(ForbiddenException);
  });

  it('Given the owner, When removing, Then the record is deleted', async () => {
    const { service, prisma } = setup();

    await service.remove(1, 3);

    expect(prisma.file.delete).toHaveBeenCalledWith({ where: { id: 3 } });
  });

  it('Given the owner, When removing, Then the file is deleted from the disk', async () => {
    const { service } = setup();

    await service.remove(1, 3);

    expect(unlink).toHaveBeenCalledWith(join('uploads', 'uuid-1.pdf'));
  });

  it('Given a file already gone from the disk, When removing, Then the error is ignored', async () => {
    const { service } = setup();
    vi.mocked(unlink).mockRejectedValue(new Error('ENOENT'));

    const result = service.remove(1, 3);

    await expect(result).resolves.toBeUndefined();
  });
});
