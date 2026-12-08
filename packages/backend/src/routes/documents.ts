import { randomBytes } from 'node:crypto';
import { Router } from 'express';
import {
  CreateDocumentRequestSchema,
  CreateLinkRequestSchema,
  DocumentAccessResponseSchema,
  DocumentDetailSchema,
  DocumentSummarySchema,
  UpdateDocumentRequestSchema,
  UpsertMemberRequestSchema,
  roleAtLeast,
  type DocumentAccessLevel,
  type DocumentDetail,
  type DocumentSummary,
} from '@collabwrite/shared';
import { requireAuth } from '../http/auth-middleware.js';
import { DuplicateDocumentError, type DocumentRecord, type DocumentRegistry } from '../store/document-registry.js';
import type { UserStore } from '../store/user-store.js';

const DOCUMENT_ID_PATTERN = /^[A-Za-z0-9._-]{1,120}$/;

function createDocumentId(): string {
  return `doc-${Date.now().toString(36)}-${randomBytes(3).toString('hex')}`;
}

async function toSummary(
  record: DocumentRecord,
  userId: string,
  registry: DocumentRegistry,
): Promise<DocumentSummary> {
  const role = (await registry.resolveUserRole(record.id, userId)) ?? 'view';
  return DocumentSummarySchema.parse({
    id: record.id,
    title: record.title,
    createdAt: record.createdAt,
    updatedAt: record.updatedAt,
    ownerId: record.ownerId,
    role,
  });
}

async function toDetail(
  record: DocumentRecord,
  userId: string,
  registry: DocumentRegistry,
  users: UserStore,
): Promise<DocumentDetail> {
  const summary = await toSummary(record, userId, registry);
  const ownerRecord = await users.findById(record.ownerId);
  const members = await Promise.all(
    record.members.map(async (member) => {
      const user = await users.findById(member.userId);
      if (!user) return null;
      return {
        userId: user.id,
        email: user.email,
        name: user.name,
        role: member.role,
        addedAt: member.addedAt,
      };
    }),
  );

  return DocumentDetailSchema.parse({
    ...summary,
    owner: ownerRecord
      ? { id: ownerRecord.id, email: ownerRecord.email, name: ownerRecord.name }
      : { id: record.ownerId, email: 'unknown@localhost', name: 'Unknown user' },
    members: members.filter((member): member is NonNullable<typeof member> => member !== null),
    links: record.links,
  });
}

export function createDocumentsRouter(deps: { registry: DocumentRegistry; users: UserStore }): Router {
  const { registry, users } = deps;
  const router = Router();

  router.use(requireAuth);

  router.get('/', async (req, res) => {
    const records = await registry.listForUser(req.userId as string);
    const documents = await Promise.all(records.map((record) => toSummary(record, req.userId as string, registry)));
    res.json({ documents });
  });

  router.post('/', async (req, res) => {
    const parsed = CreateDocumentRequestSchema.safeParse(req.body ?? {});
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid request', details: parsed.error.issues });
      return;
    }

    const userId = req.userId as string;
    const id = parsed.data.id ?? createDocumentId();
    if (!DOCUMENT_ID_PATTERN.test(id)) {
      res.status(400).json({ error: 'Invalid document id' });
      return;
    }

    const existing = await registry.get(id);
    if (existing) {
      const role = await registry.resolveUserRole(id, userId);
      if (!role) {
        res.status(403).json({ error: 'You do not have access to this document' });
        return;
      }
      res.json({ document: await toDetail(existing, userId, registry, users) });
      return;
    }

    try {
      const record = await registry.create({ id, ownerId: userId, title: parsed.data.title });
      res.status(201).json({ document: await toDetail(record, userId, registry, users) });
    } catch (error) {
      if (error instanceof DuplicateDocumentError) {
        const role = await registry.resolveUserRole(id, userId);
        if (!role) {
          res.status(403).json({ error: 'You do not have access to this document' });
          return;
        }
        const record = await registry.get(id);
        res.json({ document: await toDetail(record as DocumentRecord, userId, registry, users) });
        return;
      }
      throw error;
    }
  });

  router.get('/:id/access', async (req, res) => {
    const userId = req.userId as string;
    const id = req.params.id;
    if (!id) {
      res.status(400).json({ error: 'Missing document id' });
      return;
    }

    let role: DocumentAccessLevel | null = await registry.resolveUserRole(id, userId);
    const shareToken = typeof req.query.share === 'string' ? req.query.share : undefined;
    if (!role && shareToken) {
      const linkRole = await registry.resolveLinkRole(id, shareToken);
      if (linkRole) {
        await registry.upsertMember(id, { userId, role: linkRole });
        role = linkRole;
      }
    }

    if (!role) {
      res.status(403).json({ error: 'You do not have access to this document' });
      return;
    }

    const record = await registry.get(id);
    if (!record) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }

    res.json(
      DocumentAccessResponseSchema.parse({
        documentId: id,
        role,
        title: record.title,
        ownerId: record.ownerId,
      }),
    );
  });

  router.get('/:id', async (req, res) => {
    const userId = req.userId as string;
    const id = req.params.id;
    const role = id ? await registry.resolveUserRole(id, userId) : null;
    if (!id || !role) {
      res.status(403).json({ error: 'You do not have access to this document' });
      return;
    }
    const record = await registry.get(id);
    res.json({ document: await toDetail(record as DocumentRecord, userId, registry, users) });
  });

  router.patch('/:id', async (req, res) => {
    const userId = req.userId as string;
    const id = req.params.id;
    const parsed = UpdateDocumentRequestSchema.safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    const role = await registry.resolveUserRole(id, userId);
    if (!role || !roleAtLeast(role, 'edit')) {
      res.status(403).json({ error: 'Editing this document requires edit access' });
      return;
    }
    const record = await registry.setTitle(id, parsed.data.title);
    if (!record) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.json({ document: await toDetail(record, userId, registry, users) });
  });

  router.put('/:id/members', async (req, res) => {
    const userId = req.userId as string;
    const id = req.params.id;
    const parsed = UpsertMemberRequestSchema.safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: 'Invalid request', details: parsed.success ? undefined : parsed.error.issues });
      return;
    }
    const role = await registry.resolveUserRole(id, userId);
    if (role !== 'owner') {
      res.status(403).json({ error: 'Only the owner can manage access' });
      return;
    }
    const target = await users.findByEmail(parsed.data.email);
    if (!target) {
      res.status(404).json({ error: 'No user found with that email' });
      return;
    }
    if (target.id === userId) {
      res.status(400).json({ error: 'The owner already has full access' });
      return;
    }
    const record = await registry.upsertMember(id, { userId: target.id, role: parsed.data.role });
    if (!record) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.json({ document: await toDetail(record, userId, registry, users) });
  });

  router.delete('/:id/members/:memberId', async (req, res) => {
    const userId = req.userId as string;
    const id = req.params.id;
    const memberId = req.params.memberId;
    if (!id || !memberId) {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    const role = await registry.resolveUserRole(id, userId);
    if (role !== 'owner') {
      res.status(403).json({ error: 'Only the owner can manage access' });
      return;
    }
    const record = await registry.removeMember(id, memberId);
    if (!record) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.json({ document: await toDetail(record, userId, registry, users) });
  });

  router.post('/:id/links', async (req, res) => {
    const userId = req.userId as string;
    const id = req.params.id;
    const parsed = CreateLinkRequestSchema.safeParse(req.body);
    if (!id || !parsed.success) {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    const role = await registry.resolveUserRole(id, userId);
    if (role !== 'owner') {
      res.status(403).json({ error: 'Only the owner can create share links' });
      return;
    }
    const result = await registry.addLink(id, parsed.data.role);
    if (!result) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.status(201).json({
      document: await toDetail(result.record, userId, registry, users),
      link: result.link,
    });
  });

  router.delete('/:id/links/:token', async (req, res) => {
    const userId = req.userId as string;
    const id = req.params.id;
    const token = req.params.token;
    if (!id || !token) {
      res.status(400).json({ error: 'Invalid request' });
      return;
    }
    const role = await registry.resolveUserRole(id, userId);
    if (role !== 'owner') {
      res.status(403).json({ error: 'Only the owner can manage share links' });
      return;
    }
    const record = await registry.removeLink(id, token);
    if (!record) {
      res.status(404).json({ error: 'Document not found' });
      return;
    }
    res.json({ document: await toDetail(record, userId, registry, users) });
  });

  return router;
}
