import api from './client.js';

export const foodMenuApi = {
  getCategories: async ({ all = true } = {}) => {
    const res = await api.get('/food/categories', { params: all ? { all: 'true' } : {} });
    return res.data?.data || [];
  },

  createCategory: async (payload) => {
    const res = await api.post('/food/categories', payload);
    return res.data?.data;
  },

  updateCategory: async (categoryId, payload) => {
    const res = await api.put(`/food/categories/${categoryId}`, payload);
    return res.data?.data;
  },

  updateCategoryStatus: async (categoryId, isActive) => {
    const res = await api.patch(`/food/categories/${categoryId}/status`, { is_active: Boolean(isActive) });
    return res.data?.data;
  },

  getItems: async (filters = {}) => {
    const params = {
      available: filters.available || 'all',
      include_inactive_categories: 'true',
    };
    if (filters.category_id && filters.category_id !== 'all') params.category_id = filters.category_id;
    if (filters.search && filters.search.trim()) params.search = filters.search.trim();
    if (filters.special) params.special = 'true';
    if (filters.page) params.page = filters.page;
    if (filters.limit) params.limit = filters.limit;

    const res = await api.get('/food/items', { params });
    return res.data;
  },

  createItem: async (payload) => {
    const res = await api.post('/food/items', payload);
    return res.data?.data;
  },

  updateItem: async (itemId, payload) => {
    const res = await api.put(`/food/items/${itemId}`, payload);
    return res.data?.data;
  },

  updateItemAvailability: async (itemId, isAvailable) => {
    const res = await api.patch(`/food/items/${itemId}/availability`, { is_available: Boolean(isAvailable) });
    return res.data?.data;
  },

  updateItemSpecial: async (itemId, payload) => {
    const res = await api.patch(`/food/items/${itemId}/special`, payload);
    return res.data?.data;
  },
};

export default foodMenuApi;
