import type { NextApiRequest, NextApiResponse } from 'next';
import { getWatchLocationRequest } from '@/lib/watchLocationRequest';

export default async function handle(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET') {
    res.setHeader('Allow', ['GET']);
    return res.status(405).json({ message: `วิธี ${req.method} ไม่อนุญาต` });
  }

  const { uId, takecare_id } = req.query;
  if (typeof uId !== 'string' || typeof takecare_id !== 'string') {
    return res.status(400).json({ requested: false, requestedAt: null, message: 'Invalid parameters' });
  }

  const usersId = Number(uId);
  const takecareId = Number(takecare_id);
  if (
    !Number.isInteger(usersId) ||
    usersId <= 0 ||
    !Number.isInteger(takecareId) ||
    takecareId <= 0
  ) {
    return res.status(400).json({ requested: false, requestedAt: null, message: 'Invalid parameters' });
  }

  res.setHeader('Cache-Control', 'no-store');
  const status = await getWatchLocationRequest(usersId, takecareId);
  return res.status(200).json(status);
}
