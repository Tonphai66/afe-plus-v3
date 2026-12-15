import axios from 'axios';
import { headers } from './helpFunction';
import {
  DashboardCaseItem,
  DashboardMonthlyStat,
} from '@/types/adminDashboard';

export const getHelp = async (params?: {
  startDate?: string;
  endDate?: string;
  status?: string;
}): Promise<{
  message: string;
  data: DashboardCaseItem[];
  monthlyStats: DashboardMonthlyStat[];
  refreshedAccessToken?: string | null;
}> => {
  const accessToken =
    typeof window !== 'undefined' ? localStorage.getItem('token') : '';
  const query = new URLSearchParams();
  if (params?.startDate) query.set('startDate', params.startDate);
  if (params?.endDate) query.set('endDate', params.endDate);
  if (params?.status) query.set('status', params.status);

  const qs = query.toString();
  const response = await axios.get(
    `/api/admin/getHelp${qs ? `?${qs}` : ''}`,
    headers(accessToken || '')
  );
  if (typeof window !== 'undefined' && response.data?.refreshedAccessToken) {
    localStorage.setItem('token', response.data.refreshedAccessToken);
  }
  return response.data;
};
