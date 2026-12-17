import { createReadStream } from 'node:fs';
import multipart from '@fastify/multipart';
import type { FastifyPluginAsync } from 'fastify';
import { assetFileUrl, UploadError, type AssetService } from '../assets/asset-service';

/**
 * Uploaded 3D models.
 *   POST   /api/assets            multipart form, field "file" (.glb) -> { asset, url, stats }
 *   GET    /api/assets            list (newest first)
 *   GET    /api/assets/:id        metadata
 *   GET    /api/assets/:id/file   the optimized .glb
 *   DELETE /api/assets/:id
 */
export function assetRoutes(service: AssetService, maxBytes: number): FastifyPluginAsync {
  return async (app) => {
    await app.register(multipart, { limits: { fileSize: maxBytes + 1, files: 1 } });

    app.post('/api/assets', async (req, reply) => {
      const file = await req.file();
      if (!file) return reply.code(400).send({ error: 'Send a .glb file in the "file" form field.' });
      let buffer: Buffer;
      try {
        buffer = await file.toBuffer();
      } catch {
        return reply.code(413).send({ error: `The file is larger than ${Math.round(maxBytes / 1024 / 1024)} MB.` });
      }
      try {
        const { asset, stats } = await service.upload(file.filename, new Uint8Array(buffer));
        return reply.code(201).send({ asset, url: assetFileUrl(asset.id), stats });
      } catch (err) {
        if (err instanceof UploadError) return reply.code(err.status).send({ error: err.message });
        throw err;
      }
    });

    app.get('/api/assets', async () => ({ assets: (await service.list()).map((a) => ({ ...a, url: assetFileUrl(a.id) })) }));

    app.get<{ Params: { id: string } }>('/api/assets/:id', async (req, reply) => {
      const asset = await service.get(req.params.id);
      return asset ? { ...asset, url: assetFileUrl(asset.id) } : reply.code(404).send({ error: 'Asset not found.' });
    });

    app.get<{ Params: { id: string } }>('/api/assets/:id/file', async (req, reply) => {
      const asset = await service.get(req.params.id);
      if (!asset) return reply.code(404).send({ error: 'Asset not found.' });
      return reply
        .header('Content-Type', 'model/gltf-binary')
        .header('Content-Length', asset.size)
        .header('Cache-Control', 'public, max-age=31536000, immutable')
        .send(createReadStream(service.filePath(asset.id)));
    });

    app.delete<{ Params: { id: string } }>('/api/assets/:id', async (req, reply) => {
      return (await service.remove(req.params.id)) ? reply.code(204).send() : reply.code(404).send({ error: 'Asset not found.' });
    });
  };
}
