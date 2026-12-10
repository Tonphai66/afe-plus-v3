import axios from 'axios';
import { headers } from './helpFunction';
import { DashboardSummaryData } from '@/types/adminDashboard';

export const getDashboardSummary = async (): Promise<{
  message: string;
  data: DashboardSummaryData;
}> => {
  const accessToken =
    typeof window !== 'undefined' ? localStorage.getItem('token') : '';
  const response = await axios.get(
    '/api/admin/dashboardSummary',
    headers(accessToken || '')
  );
  return response.data;
};
