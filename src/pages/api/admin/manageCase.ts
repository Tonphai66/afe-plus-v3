import type { NextApiRequest, NextApiResponse } from 'next';
import authMiddleware from '@/lib/authMiddleware';
import prisma from '@/lib/prisma';

const handler = async (req: NextApiRequest, res: NextApiResponse) => {
  if (req.method !== 'PUT') {
    res.setHeader('Allow', ['PUT']);
    return res.status(405).json({ message: 'Method not allowed' });
  }

  try {
    const { sourceType, id, action } = req.body || {};
    const numericId = Number(id);
    const adminUserId = Number((req as any).user?.userId);

    if (
      !Number.isFinite(numericId) ||
      numericId <= 0 ||
      !Number.isFinite(adminUserId) ||
      adminUserId <= 0 ||
      (action !== 'receive' && action !== 'close')
    ) {
      return res.status(400).json({ message: 'พารามิเตอร์สำหรับจัดการเคสไม่ถูกต้อง' });
    }

    if (sourceType === 'extendedhelp') {
      const existing = await prisma.extendedhelp.findUnique({
        where: { exten_id: numericId },
      });
      if (!existing) {
        return res.status(404).json({ message: 'ไม่พบข้อมูลเคสขอความช่วยเหลือ' });
      }

      const now = new Date();
      const data =
        action === 'receive'
          ? {
              exten_received_user_id: existing.exten_received_user_id ?? adminUserId,
              exten_received_date: existing.exten_received_date ?? now,
            }
          : {
              exten_received_user_id: existing.exten_received_user_id ?? adminUserId,
              exten_received_date: existing.exten_received_date ?? now,
              exten_closed_user_id: adminUserId,
              exted_closed_date: now,
            };

      const updated = await prisma.extendedhelp.update({
        where: { exten_id: numericId },
        data,
      });

      return res.status(200).json({
        message: 'Success',
        data: updated,
        refreshedAccessToken: (req as any).userAccessToken ?? null,
      });
    }

    if (sourceType === 'fall_records') {
      const existing = await prisma.fall_records.findUnique({
        where: { fall_id: numericId },
      });
      if (!existing) {
        return res.status(404).json({ message: 'ไม่พบข้อมูลประวัติการหกล้ม' });
      }

      const updated = await prisma.fall_records.update({
        where: { fall_id: numericId },
        data: {
          fall_status: 0,
          noti_status: 0,
        },
      });

      return res.status(200).json({
        message: 'Success',
        data: updated,
        refreshedAccessToken: (req as any).userAccessToken ?? null,
      });
    }

    return res.status(400).json({ message: 'ประเภทเคสนี้ไม่รองรับการแก้ไขโดยตรง' });
  } catch (error) {
    console.error('Error managing dashboard case:', error);
    return res.status(500).json({ message: 'ไม่สามารถอัปเดตสถานะเคสได้' });
  }
};

export default authMiddleware(handler);
