import axios from 'axios';

const API_BASE_URL = import.meta.env.VITE_API_URL || '/api';
export const apiBaseUrl = API_BASE_URL;

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use(
  (config) => {
    const token = localStorage.getItem('access_token');
    if (token) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    const originalRequest = error.config;
    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;
      try {
        const refresh = localStorage.getItem('refresh_token');
        if (refresh) {
          const response = await axios.post(`${API_BASE_URL}/auth/token/refresh/`, {
            refresh,
          });
          localStorage.setItem('access_token', response.data.access);
          originalRequest.headers.Authorization = `Bearer ${response.data.access}`;
          return api(originalRequest);
        }
      } catch {
        localStorage.removeItem('access_token');
        localStorage.removeItem('refresh_token');
        window.location.href = '/login';
      }
    }
    return Promise.reject(error);
  }
);

export const authAPI = {
  login: (data: { username: string; password: string }) =>
    api.post('/auth/token/', data),
  refresh: (refresh: string) =>
    api.post('/auth/token/refresh/', { refresh }),
  register: (data: any) =>
    api.post('/auth/register/', data),
  getProfile: () =>
    api.get('/accounts/me/'),
  updateProfile: (data: any) =>
    api.patch('/accounts/me/', data),
  getUsers: () =>
    api.get('/accounts/'),
};

export const camerasAPI = {
  list: (params?: any) => api.get('/cameras/', { params }),
  get: (id: number) => api.get(`/cameras/${id}/`),
  create: (data: any) => api.post('/cameras/', data),
  update: (id: number, data: any) => api.put(`/cameras/${id}/`, data),
  delete: (id: number) => api.delete(`/cameras/${id}/`),
  updateStatus: (id: number, status: string) =>
    api.patch(`/cameras/${id}/status/`, { status }),
  snapshot: (id: number) => api.get(`/cameras/${id}/snapshot/`),
};

export const incidentsAPI = {
  list: (params?: any) => api.get('/incidents/', { params }),
  get: (id: number) => api.get(`/incidents/${id}/`),
  create: (data: FormData | any) => api.post('/incidents/', data, {
    headers: data instanceof FormData ? { 'Content-Type': 'multipart/form-data' } : {},
  }),
  update: (id: number, data: any) => api.put(`/incidents/${id}/`, data),
  delete: (id: number) => api.delete(`/incidents/${id}/`),
  deleteAll: () => api.delete('/incidents/delete_all/'),
  statusTransition: (id: number, status: string) =>
    api.patch(`/incidents/${id}/status/`, { status }),
  dashboardStats: () => api.get('/incidents/dashboard-stats/'),
  createFromDetection: (data: any) => api.post('/incidents/create-from-detection/', data, {
    headers: data instanceof FormData ? { 'Content-Type': 'multipart/form-data' } : {},
  }),
};

export const detectionsAPI = {
  list: (params?: any) => api.get('/detections/', { params }),
  get: (id: number) => api.get(`/detections/${id}/`),
};

export const recommendationsAPI = {
  list: (params?: any) => api.get('/recommendations/', { params }),
  get: (id: number) => api.get(`/recommendations/${id}/`),
  accept: (id: number, data: { is_accepted: boolean }) =>
    api.post(`/recommendations/${id}/respond/`, data),
};

export const notificationsAPI = {
  list: (params?: any) => api.get('/notifications/', { params }),
  markRead: (id: number) => api.post(`/notifications/${id}/mark-read/`),
  markAllRead: () => api.post('/notifications/mark-all-read/'),
  unreadCount: () => api.get('/notifications/unread_count/'),
};

export const reportsAPI = {
  list: () => api.get('/reports/'),
  get: (id: number) => api.get(`/reports/${id}/`),
  generate: (data: any) => api.post('/reports/generate/', data),
  downloadPdf: (id: number) => api.get(`/reports/${id}/download-pdf/`, {
    responseType: 'blob',
  }),
  downloadExcel: (id: number) => api.get(`/reports/${id}/download-excel/`, {
    responseType: 'blob',
  }),
};

export const analyticsAPI = {
  incidentSummary: () => api.get('/analytics/incident-summary/'),
  highRiskLocations: () => api.get('/analytics/high-risk-locations/'),
  peakHours: () => api.get('/analytics/peak-hours/'),
  responseTimes: () => api.get('/analytics/response-times/'),
  severityDistribution: () => api.get('/analytics/severity-distribution/'),
  trendAnalysis: (params?: any) => api.get('/analytics/trend-analysis/', { params }),
  heatmapData: () => api.get('/analytics/heatmap-data/'),
};

export const contactsAPI = {
  list: (params?: any) => api.get('/contacts/', { params }),
  get: (id: number) => api.get(`/contacts/${id}/`),
  create: (data: any) => api.post('/contacts/', data),
  update: (id: number, data: any) => api.put(`/contacts/${id}/`, data),
  delete: (id: number) => api.delete(`/contacts/${id}/`),
};

export const zonesAPI = {
  list: () => api.get('/zones/'),
  get: (id: number) => api.get(`/zones/${id}/`),
  create: (data: any) => api.post('/zones/', data),
  update: (id: number, data: any) => api.put(`/zones/${id}/`, data),
  delete: (id: number) => api.delete(`/zones/${id}/`),
};

const AI_BASE_URL = (import.meta.env.VITE_AI_URL || '/ai').replace(/\/+$/, '');

const aiHttp = axios.create({
  baseURL: AI_BASE_URL,
  headers: { 'X-API-Key': 'ai-service-key' },
});

export const aiAPI = {
  health: () => aiHttp.get('/health'),
  registerCamera: (data: any) => aiHttp.post('/cameras/register', data),
  deregisterCamera: (id: number) => aiHttp.post(`/cameras/${id}/deregister`),
  listCameras: () => aiHttp.get('/cameras'),
  getFrame: (id: number) => aiHttp.get(`/cameras/${id}/frame`, {
    responseType: 'blob',
  }),
  detectOnCamera: (id: number) => aiHttp.get(`/cameras/${id}/detect`),
  detectFrame: (file: File, camera_id?: number) => {
    const fd = new FormData();
    fd.append('file', file);
    if (camera_id !== undefined) fd.append('camera_id', String(camera_id));
    return aiHttp.post('/detect/frame', fd);
  },
  getVideoStream: (id: number, token?: string) => {
    let url = `${AI_BASE_URL}/stream/${id}/video`;
    if (token) url += `?token=${encodeURIComponent(token)}`;
    return url;
  },
  generateRecommendations: (data: any) => aiHttp.post('/recommendations/generate', data),
  getConfig: () => aiHttp.get('/config'),
  updateConfig: (data: any) => axios.post(`${AI_BASE_URL}/config`, data),
};

export default api;
