import type { NextApiRequest, NextApiResponse } from 'next';
import authMiddleware from '@/lib/authMiddleware';
import prisma from '@/lib/prisma';

const handler = async (req: NextApiRequest, res: NextApiResponse) => {
  try {
    if (req.method === 'GET') {
      const rows = await prisma.equipment.findMany({
        orderBy: { equipment_id: 'asc' },
      });
      return res.status(200).json({
        message: 'Success',
        data: rows,
        refreshedAccessToken: (req as any).userAccessToken ?? null,
      });
    }

    if (req.method === 'POST') {
      const rawCode = String(req.body?.equipment_code ?? '').trim().toUpperCase();
      const rawName = String(req.body?.equipment_name ?? '').trim();

      if (!rawCode || !rawName) {
        return res
          .status(400)
          .json({ message: 'กรุณากรอกรหัสครุภัณฑ์และชื่ออุปกรณ์ให้ครบถ้วน' });
      }

      const duplicate = await prisma.equipment.findUnique({
        where: { equipment_code: rawCode },
      });
      if (duplicate) {
        return res
          .status(409)
          .json({ message: `รหัสครุภัณฑ์ "${rawCode}" มีอยู่ในระบบแล้ว` });
      }

      const created = await prisma.equipment.create({
        data: {
          equipment_code: rawCode,
          equipment_name: rawName,
          equipment_status: 1,
          equipment_create_date: new Date(),
          equipment_update_date: new Date(),
        },
      });

      return res.status(201).json({
        message: 'Success',
        data: created,
        refreshedAccessToken: (req as any).userAccessToken ?? null,
      });
    }

    if (req.method === 'PUT') {
      const equipmentId = Number(req.body?.equipment_id);
      if (!Number.isFinite(equipmentId) || equipmentId <= 0) {
        return res.status(400).json({ message: 'รหัส equipment_id ไม่ถูกต้อง' });
      }

      const existing = await prisma.equipment.findUnique({
        where: { equipment_id: equipmentId },
      });
      if (!existing) {
        return res.status(404).json({ message: 'ไม่พบข้อมูลครุภัณฑ์' });
      }

      const updateData: {
        equipment_code?: string;
        equipment_name?: string;
        equipment_status?: number;
        equipment_update_date: Date;
      } = {
        equipment_update_date: new Date(),
      };

      if (req.body?.equipment_code !== undefined) {
        const nextCode = String(req.body.equipment_code).trim().toUpperCase();
        if (!nextCode) {
          return res.status(400).json({ message: 'รหัสครุภัณฑ์ต้องไม่เป็นค่าว่าง' });
        }
        if (nextCode !== existing.equipment_code) {
          const dup = await prisma.equipment.findUnique({
            where: { equipment_code: nextCode },
          });
          if (dup) {
            return res
              .status(409)
              .json({ message: `รหัสครุภัณฑ์ "${nextCode}" มีอยู่ในระบบแล้ว` });
          }
        }
        updateData.equipment_code = nextCode;
      }

      if (req.body?.equipment_name !== undefined) {
        const nextName = String(req.body.equipment_name).trim();
        if (!nextName) {
          return res.status(400).json({ message: 'ชื่อครุภัณฑ์ต้องไม่เป็นค่าว่าง' });
        }
        updateData.equipment_name = nextName;
      }

      if (req.body?.equipment_status !== undefined) {
        const nextStatus = Number(req.body.equipment_status);
        if (nextStatus !== 0 && nextStatus !== 1) {
          return res.status(400).json({ message: 'สถานะต้องเป็น 0 (ถูกยืม) หรือ 1 (ว่าง)' });
        }
        updateData.equipment_status = nextStatus;
      }

      const updated = await prisma.equipment.update({
        where: { equipment_id: equipmentId },
        data: updateData,
      });

      return res.status(200).json({
        message: 'Success',
        data: updated,
        refreshedAccessToken: (req as any).userAccessToken ?? null,
      });
    }

    if (req.method === 'DELETE') {
      const equipmentId = Number(req.query?.equipment_id ?? req.body?.equipment_id);
      if (!Number.isFinite(equipmentId) || equipmentId <= 0) {
        return res.status(400).json({ message: 'รหัส equipment_id ไม่ถูกต้อง' });
      }

      const linkedCount = await prisma.borrowequipment_list.count({
        where: { equipment_id: equipmentId },
      });
      if (linkedCount > 0) {
        return res.status(400).json({
          message: 'ไม่สามารถลบครุภัณฑ์นี้ได้ เนื่องจากมีประวัติการยืม-คืนอยู่ในระบบ',
        });
      }

      await prisma.equipment.delete({
        where: { equipment_id: equipmentId },
      });

      return res.status(200).json({
        message: 'Success',
        refreshedAccessToken: (req as any).userAccessToken ?? null,
      });
    }

    res.setHeader('Allow', ['GET', 'POST', 'PUT', 'DELETE']);
    return res.status(405).json({ message: 'Method not allowed' });
  } catch (error) {
    console.error('Error managing equipment:', error);
    return res.status(500).json({ message: 'ไม่สามารถจัดการข้อมูลครุภัณฑ์ได้' });
  }
};

export default authMiddleware(handler);
