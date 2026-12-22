import api from './client.js';

export const foodOrderApi = {
  getOrders: async (filters = {}) => {
    const params = {};

    if (filters.status && filters.status !== 'all' && filters.status !== 'All') {
      params.status = filters.status;
    }
    if (filters.room && typeof filters.room === 'string' && filters.room.trim()) {
      params.room = filters.room.trim();
    }
    if (filters.date && typeof filters.date === 'string' && filters.date.trim()) {
      params.date = filters.date.trim();
    }
    if (filters.search && typeof filters.search === 'string' && filters.search.trim()) {
      params.search = filters.search.trim();
    }
    if (filters.page && Number.isInteger(Number(filters.page)) && Number(filters.page) > 0) {
      params.page = Number(filters.page);
    }
    if (filters.limit && Number.isInteger(Number(filters.limit)) && Number(filters.limit) > 0) {
      params.limit = Number(filters.limit);
    }

    const response = await api.get('/food/orders', { params });
    return response.data;
  },

  getOrderStats: async () => {
    const response = await api.get('/food/orders/stats/overview');
    return response.data?.data || {};
  },

  updateOrderStatus: async (orderCode, nextStatus, reason) => {
    if (!orderCode || typeof orderCode !== 'string' || !orderCode.trim()) {
      throw new Error('Order code is required to update order status.');
    }
    if (!nextStatus || typeof nextStatus !== 'string' || !nextStatus.trim()) {
      throw new Error('Target status is required to update order status.');
    }

    const payload = { status: nextStatus.trim() };
    if (reason !== undefined && reason !== null && typeof reason === 'string' && reason.trim()) {
      payload.change_reason = reason.trim();
    }

    const response = await api.patch(
      `/food/orders/code/${encodeURIComponent(orderCode.trim())}/status`,
      payload
    );
    return response.data;
  },
};

export const getOrders = foodOrderApi.getOrders;
export const getOrderStats = foodOrderApi.getOrderStats;
export const updateOrderStatus = foodOrderApi.updateOrderStatus;
export default foodOrderApi;
