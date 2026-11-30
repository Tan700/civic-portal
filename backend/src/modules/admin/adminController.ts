import { Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { prisma } from '../../db/client.js';
import { clearSettingsCache, validateSettingValueShape } from '../../config/settings.js';
import { Role } from '@prisma/client';

export const createOrgNodeSchema = z.object({
  code: z.string().min(2),
  name: z.string().min(2),
  type: z.string(),
  parentId: z.string().uuid().optional()
});

export const createUserSchema = z.object({
  phone: z.string().min(10),
  name: z.string().min(2),
  email: z.string().email().optional(),
  language: z.enum(['en', 'mr']).default('en')
});

export const createAssignmentSchema = z.object({
  userId: z.string().uuid(),
  role: z.nativeEnum(Role),
  orgNodeId: z.string().uuid(),
  departmentId: z.string().uuid().optional()
});

export const createCategorySchema = z.object({
  code: z.string().min(2),
  nameEn: z.string().min(2),
  nameMr: z.string().min(2)
});

export const createSubtypeSchema = z.object({
  categoryId: z.string().uuid(),
  departmentId: z.string().uuid(),
  code: z.string().min(2),
  nameEn: z.string().min(2),
  nameMr: z.string().min(2),
  priority: z.enum(['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'])
});

export const createSettingChangeRequestSchema = z.object({
  key: z.string().min(2),
  proposedValue: z.string()
});

export const approveChangeRequestSchema = z.object({
  decision: z.enum(['APPROVE', 'REJECT']),
  rejectionReason: z.string().optional()
});

export async function getOrgNodes(req: Request, res: Response, next: NextFunction) {
  try {
    const nodes = await prisma.orgNode.findMany({
      where: { tenantId: req.userScope!.tenantId }
    });
    return res.status(200).json(nodes);
  } catch (error) {
    next(error);
  }
}

export async function createOrgNode(req: Request, res: Response, next: NextFunction) {
  try {
    const { code, name, type, parentId } = req.body;
    let path = `/${code}`;
    if (parentId) {
      const parent = await prisma.orgNode.findUnique({ where: { id: parentId } });
      if (parent) {
        path = `${parent.path}/${code}`;
      }
    }

    const node = await prisma.orgNode.create({
      data: {
        tenantId: req.userScope!.tenantId,
        code,
        name,
        type,
        parentId,
        path
      }
    });

    return res.status(201).json(node);
  } catch (error) {
    next(error);
  }
}

export async function getUsers(req: Request, res: Response, next: NextFunction) {
  try {
    const users = await prisma.user.findMany({
      where: { tenantId: req.userScope!.tenantId },
      include: { assignments: { include: { orgNode: true, department: true } } }
    });

    return res.status(200).json(
      users.map((u) => ({
        id: u.id,
        tenantId: u.tenantId,
        phoneMasked: u.phone.slice(-4),
        name: u.name,
        email: u.email,
        language: u.language,
        active: u.active,
        lastLoginAt: u.lastLoginAt?.toISOString() || null,
        assignments: u.assignments.map((a) => ({
          id: a.id,
          role: a.role,
          orgNodeId: a.orgNodeId,
          orgNodeName: a.orgNode.name,
          orgNodeType: a.orgNode.type,
          departmentId: a.departmentId,
          departmentName: a.department?.name || null
        }))
      }))
    );
  } catch (error) {
    next(error);
  }
}

export async function createUser(req: Request, res: Response, next: NextFunction) {
  try {
    const { phone, name, email, language } = req.body;
    const user = await prisma.user.create({
      data: {
        tenantId: req.userScope!.tenantId,
        phone,
        name,
        email,
        language
      },
      include: { assignments: true }
    });

    return res.status(201).json({
      id: user.id,
      tenantId: user.tenantId,
      phoneMasked: user.phone.slice(-4),
      name: user.name,
      email: user.email,
      language: user.language,
      active: user.active,
      assignments: []
    });
  } catch (error) {
    next(error);
  }
}

export async function getAssignments(req: Request, res: Response, next: NextFunction) {
  try {
    const assignments = await prisma.userAssignment.findMany({
      where: { tenantId: req.userScope!.tenantId },
      include: { orgNode: true, department: true }
    });

    return res.status(200).json(
      assignments.map((a) => ({
        id: a.id,
        role: a.role,
        orgNodeId: a.orgNodeId,
        orgNodeName: a.orgNode.name,
        orgNodeType: a.orgNode.type,
        departmentId: a.departmentId,
        departmentName: a.department?.name || null
      }))
    );
  } catch (error) {
    next(error);
  }
}

export async function createAssignment(req: Request, res: Response, next: NextFunction) {
  try {
    const { userId, role, orgNodeId, departmentId } = req.body;
    const assignment = await prisma.userAssignment.create({
      data: {
        tenantId: req.userScope!.tenantId,
        userId,
        role,
        orgNodeId,
        departmentId
      },
      include: { orgNode: true, department: true }
    });

    return res.status(201).json({
      id: assignment.id,
      role: assignment.role,
      orgNodeId: assignment.orgNodeId,
      orgNodeName: assignment.orgNode.name,
      orgNodeType: assignment.orgNode.type,
      departmentId: assignment.departmentId,
      departmentName: assignment.department?.name || null
    });
  } catch (error) {
    next(error);
  }
}

export async function getCategories(req: Request, res: Response, next: NextFunction) {
  try {
    const categories = await prisma.category.findMany({
      where: { tenantId: req.userScope!.tenantId }
    });
    return res.status(200).json(categories);
  } catch (error) {
    next(error);
  }
}

export async function createCategory(req: Request, res: Response, next: NextFunction) {
  try {
    const { code, nameEn, nameMr } = req.body;
    const cat = await prisma.category.create({
      data: {
        tenantId: req.userScope!.tenantId,
        code,
        nameEn,
        nameMr
      }
    });
    return res.status(201).json(cat);
  } catch (error) {
    next(error);
  }
}

export async function getSubtypes(req: Request, res: Response, next: NextFunction) {
  try {
    const subtypes = await prisma.subtype.findMany({
      where: { tenantId: req.userScope!.tenantId }
    });
    return res.status(200).json(subtypes);
  } catch (error) {
    next(error);
  }
}

export async function createSubtype(req: Request, res: Response, next: NextFunction) {
  try {
    const { categoryId, departmentId, code, nameEn, nameMr, priority } = req.body;
    const sub = await prisma.subtype.create({
      data: {
        tenantId: req.userScope!.tenantId,
        categoryId,
        departmentId,
        code,
        nameEn,
        nameMr,
        priority
      }
    });
    return res.status(201).json(sub);
  } catch (error) {
    next(error);
  }
}

export async function getSettings(req: Request, res: Response, next: NextFunction) {
  try {
    const settings = await prisma.configSetting.findMany({
      where: { tenantId: req.userScope!.tenantId }
    });
    return res.status(200).json(
      settings.map((s) => ({
        key: s.key,
        value: s.value,
        description: s.description,
        updatedAt: s.updatedAt.toISOString()
      }))
    );
  } catch (error) {
    next(error);
  }
}

export async function createSettingChangeRequest(req: Request, res: Response, next: NextFunction) {
  try {
    const { key, proposedValue } = req.body;

    const validation = validateSettingValueShape(key, proposedValue);
    if (!validation.valid) {
      return res.status(400).json({
        code: 'INVALID_SETTING_SHAPE',
        message: validation.error,
        requestId: req.id
      });
    }

    const cr = await prisma.configChangeRequest.create({
      data: {
        tenantId: req.userScope!.tenantId,
        key,
        proposedValue,
        requestedById: req.user!.userId,
        status: 'PENDING'
      }
    });

    return res.status(201).json({
      id: cr.id,
      key: cr.key,
      proposedValue: cr.proposedValue,
      status: cr.status,
      createdAt: cr.createdAt.toISOString()
    });
  } catch (error) {
    next(error);
  }
}

export async function approveSettingChangeRequest(req: Request, res: Response, next: NextFunction) {
  try {
    const { decision, rejectionReason } = req.body;
    const cr = await prisma.configChangeRequest.findUnique({
      where: { id: req.params.id }
    });

    if (!cr) {
      return res.status(404).json({ code: 'NOT_FOUND', message: 'Change request not found', requestId: req.id });
    }

    if (decision === 'APPROVE') {
      await prisma.configChangeRequest.update({
        where: { id: cr.id },
        data: {
          status: 'APPROVED',
          approvedById: req.user!.userId
        }
      });

      await prisma.configSetting.upsert({
        where: { tenantId_key: { tenantId: cr.tenantId, key: cr.key } },
        update: {
          value: cr.proposedValue,
          approvedById: req.user!.userId
        },
        create: {
          tenantId: cr.tenantId,
          key: cr.key,
          value: cr.proposedValue,
          description: `Updated via Change Request ${cr.id}`,
          approvedById: req.user!.userId
        }
      });

      clearSettingsCache();
    } else {
      await prisma.configChangeRequest.update({
        where: { id: cr.id },
        data: {
          status: 'REJECTED',
          approvedById: req.user!.userId,
          rejectionReason
        }
      });
    }

    return res.status(200).json({ success: true });
  } catch (error) {
    next(error);
  }
}

export async function getDevices(req: Request, res: Response, next: NextFunction) {
  try {
    const devices = await prisma.device.findMany({
      where: { tenantId: req.userScope!.tenantId },
      include: { user: true }
    });

    return res.status(200).json(
      devices.map((d) => ({
        id: d.id,
        userId: d.userId,
        userName: d.user.name,
        fingerprint: d.fingerprint,
        model: d.model,
        osVersion: d.osVersion,
        appVersion: d.appVersion,
        status: d.status,
        integrityVerdict: d.integrityVerdict,
        lastSeenAt: d.lastSeenAt?.toISOString() || null,
        createdAt: d.createdAt.toISOString()
      }))
    );
  } catch (error) {
    next(error);
  }
}

export async function approveDevice(req: Request, res: Response, next: NextFunction) {
  try {
    await prisma.device.update({
      where: { id: req.params.id },
      data: { status: 'APPROVED' }
    });
    return res.status(200).json({ success: true, status: 'APPROVED' });
  } catch (error) {
    next(error);
  }
}

export async function revokeDevice(req: Request, res: Response, next: NextFunction) {
  try {
    await prisma.device.update({
      where: { id: req.params.id },
      data: { status: 'REVOKED' }
    });
    return res.status(200).json({ success: true, status: 'REVOKED' });
  } catch (error) {
    next(error);
  }
}
