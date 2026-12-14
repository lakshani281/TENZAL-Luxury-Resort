import api from './client';

export const aboutApi = {
  // Public published resort story
  getAboutContent: async () => {
    const res = await api.get('/about');
    return res.data.data;
  },

  // Admin management endpoint (returns draft or published editorial record)
  getManageAboutContent: async () => {
    const res = await api.get('/about/manage');
    return res.data.data;
  },

  // Admin create/update resort story
  updateAboutContent: async (data) => {
    const res = await api.put('/about', data);
    return res.data.data;
  },
};

export default aboutApi;
