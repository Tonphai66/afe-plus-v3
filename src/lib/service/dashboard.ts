import axios from 'axios';
import { headers } from './helpFunction';
import {
  DashboardCaseSource,
  DashboardSummaryData,
} from '@/types/adminDashboard';

function persistRefreshedToken(token?: string | null) {
  if (typeof window !== 'undefined' && token) {
    localStorage.setItem('token', token);
  }
}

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
  persistRefreshedToken(response.data?.data?.refreshedAccessToken);
  return response.data;
};

export const manageDashboardCase = async (payload: {
  sourceType: DashboardCaseSource;
  id: number;
  action: 'receive' | 'close';
}) => {
  const accessToken =
    typeof window !== 'undefined' ? localStorage.getItem('token') : '';
  const response = await axios.put(
    '/api/admin/manageCase',
    payload,
    headers(accessToken || '')
  );
  persistRefreshedToken(response.data?.refreshedAccessToken);
  return response.data;
};

export const createEquipmentItem = async (payload: {
  equipment_code: string;
  equipment_name: string;
}) => {
  const accessToken =
    typeof window !== 'undefined' ? localStorage.getItem('token') : '';
  const response = await axios.post(
    '/api/admin/manageEquipment',
    payload,
    headers(accessToken || '')
  );
  persistRefreshedToken(response.data?.refreshedAccessToken);
  return response.data;
};

export const updateEquipmentItem = async (payload: {
  equipment_id: number;
  equipment_code?: string;
  equipment_name?: string;
  equipment_status?: number;
}) => {
  const accessToken =
    typeof window !== 'undefined' ? localStorage.getItem('token') : '';
  const response = await axios.put(
    '/api/admin/manageEquipment',
    payload,
    headers(accessToken || '')
  );
  persistRefreshedToken(response.data?.refreshedAccessToken);
  return response.data;
};

export const deleteEquipmentItem = async (equipmentId: number) => {
  const accessToken =
    typeof window !== 'undefined' ? localStorage.getItem('token') : '';
  const response = await axios.delete(
    `/api/admin/manageEquipment?equipment_id=${equipmentId}`,
    headers(accessToken || '')
  );
  persistRefreshedToken(response.data?.refreshedAccessToken);
  return response.data;
};
