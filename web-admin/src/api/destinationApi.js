import api from './client.js';

export const destinationApi = {
  getCategories: async () => {
    const res = await api.get('/destinations/categories');
    return res.data?.data || [];
  },

  createCategory: async (name) => {
    const res = await api.post('/destinations/categories', { name });
    return res.data?.data;
  },

  getDestinations: async (filters = {}) => {
    const params = { all: 'true' };
    if (filters.categoryId && filters.categoryId !== 'all') params.categoryId = filters.categoryId;
    if (filters.search && filters.search.trim()) params.search = filters.search.trim();
    if (filters.page) params.page = filters.page;
    if (filters.limit) params.limit = filters.limit;
    const res = await api.get('/destinations', { params });
    return res.data;
  },

  createDestination: async (payload) => {
    const res = await api.post('/destinations', payload);
    return res.data?.data;
  },

  updateDestination: async (id, payload) => {
    const res = await api.put(`/destinations/${id}`, payload);
    return res.data?.data;
  },

  updateDestinationStatus: async (id, isActive) => {
    const res = await api.patch(`/destinations/${id}/status`, { is_active: Boolean(isActive) });
    return res.data?.data;
  },
};

export default destinationApi;
