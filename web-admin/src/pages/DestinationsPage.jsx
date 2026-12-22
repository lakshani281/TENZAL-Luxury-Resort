import React, { useState, useEffect, useCallback } from 'react';
import { MapPin, Plus, Edit3, Power, RefreshCw } from 'lucide-react';
import Header from '../components/layout/Header';
import Modal from '../components/common/Modal';
import { useToast } from '../components/common/Toast';
import destinationApi from '../api/destinationApi';

const EMPTY_FORM = {
  name: '',
  category_id: '',
  location: '',
  description: '',
  image_url: 'https://images.unsplash.com/photo-1589308078059-be1415eab4c3?auto=format&fit=crop&w=1000&q=80',
  latitude: '6.7700',
  longitude: '80.9600',
  is_active: true,
};

export default function DestinationsPage() {
  const { success, error: toastError } = useToast();

  const [destinations, setDestinations] = useState([]);
  const [categories, setCategories] = useState([]);
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setErrorMsg('');
    try {
      const [cats, destRes] = await Promise.all([
        destinationApi.getCategories(),
        destinationApi.getDestinations({ categoryId: categoryFilter, search }),
      ]);
      setCategories(Array.isArray(cats) ? cats : []);
      setDestinations(Array.isArray(destRes?.data) ? destRes.data : []);
    } catch (err) {
      setErrorMsg(err.message || 'Failed to load destinations.');
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, search]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadData();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadData]);

  const openCreate = () => {
    setEditing(null);
    setForm({
      ...EMPTY_FORM,
      category_id: categories[0]?.category_id ? String(categories[0].category_id) : '',
    });
    setModalOpen(true);
  };

  const openEdit = (dest) => {
    setEditing(dest);
    setForm({
      name: dest.name || '',
      category_id: String(dest.category_id || ''),
      location: dest.location || '',
      description: dest.description || '',
      image_url: dest.image_url || '',
      latitude: String(dest.latitude ?? ''),
      longitude: String(dest.longitude ?? ''),
      is_active: Boolean(dest.is_active),
    });
    setModalOpen(true);
  };

  const handleSave = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        category_id: Number(form.category_id),
        location: form.location.trim(),
        description: form.description.trim(),
        image_url: form.image_url.trim(),
        latitude: Number(form.latitude),
        longitude: Number(form.longitude),
        is_active: Boolean(form.is_active),
      };
      if (editing) {
        await destinationApi.updateDestination(editing.destination_id, payload);
        success(`Updated "${payload.name}"`);
      } else {
        await destinationApi.createDestination(payload);
        success(`Added destination "${payload.name}"`);
      }
      setModalOpen(false);
      await loadData();
    } catch (err) {
      toastError(err.message || 'Failed to save destination.');
    } finally {
      setSaving(false);
    }
  };

  const handleToggleStatus = async (dest) => {
    try {
      await destinationApi.updateDestinationStatus(dest.destination_id, !dest.is_active);
      success(`"${dest.name}" ${!dest.is_active ? 'activated' : 'deactivated'}.`);
      await loadData();
    } catch (err) {
      toastError(err.message || 'Failed to update destination status.');
    }
  };

  return (
    <div>
      <Header
        title="Destinations"
        subtitle="Manage Haputale landmarks and attractions powering Mobile Explore and Plan My Day"
        searchPlaceholder="Search destinations..."
        searchValue={search}
        onSearchChange={setSearch}
      />

      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <select
          aria-label="Filter destinations by category"
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3.5 py-2 bg-white border border-gray-200 rounded-xl text-sm text-gray-700"
        >
          <option value="all">All Categories</option>
          {categories.map((cat) => (
            <option key={cat.category_id} value={cat.category_id}>
              {cat.name}
            </option>
          ))}
        </select>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-gray-200 rounded-xl text-sm text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-2 px-4 py-2 bg-[#275965] hover:bg-[#1e4852] text-white text-sm font-medium rounded-xl shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Add Destination
          </button>
        </div>
      </div>

      {errorMsg && (
        <div role="alert" className="mb-6 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-64 bg-white rounded-2xl border border-gray-200 animate-pulse" />
          ))}
        </div>
      ) : destinations.length === 0 ? (
        <div className="bg-white rounded-3xl border border-gray-200 p-12 text-center">
          <MapPin className="w-10 h-10 text-gray-400 mx-auto mb-3" />
          <p className="font-serif text-lg font-semibold text-gray-800">No destinations found</p>
          <p className="text-sm text-gray-500 mt-1">Add a destination or run the destinations seed script.</p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {destinations.map((dest) => (
            <div key={dest.destination_id} className="bg-white rounded-2xl border border-gray-200 overflow-hidden flex flex-col">
              <div className="relative h-40 bg-gray-100">
                <img src={dest.image_url} alt={dest.name} className="w-full h-full object-cover" />
                <span
                  className={`absolute top-3 right-3 px-2.5 py-1 rounded-full text-xs font-semibold ${
                    dest.is_active ? 'bg-emerald-600 text-white' : 'bg-gray-700 text-white'
                  }`}
                >
                  {dest.is_active ? 'Active' : 'Inactive'}
                </span>
              </div>
              <div className="p-4 flex-1 flex flex-col">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[#275965]">
                  {dest.category_name}
                </span>
                <h3 className="font-serif text-lg font-bold text-gray-900 mt-0.5">{dest.name}</h3>
                <p className="text-xs text-gray-500 mt-0.5">{dest.location}</p>
                <p className="text-xs text-gray-600 mt-2 line-clamp-2 flex-1">{dest.description}</p>
                <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between">
                  <span className="text-[11px] font-mono text-gray-500">
                    {Number(dest.latitude).toFixed(4)}, {Number(dest.longitude).toFixed(4)}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleToggleStatus(dest)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border border-gray-200 text-gray-700 hover:bg-gray-50 cursor-pointer"
                    >
                      <Power className="w-3.5 h-3.5" />
                      {dest.is_active ? 'Hide' : 'Show'}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEdit(dest)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-gray-100 text-gray-700 hover:bg-gray-200 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        title={editing ? `Edit ${editing.name}` : 'Add Destination'}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="dest-name" className="block text-xs font-semibold text-gray-700 mb-1">
                Name *
              </label>
              <input
                id="dest-name"
                type="text"
                required
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm"
              />
            </div>
            <div>
              <label htmlFor="dest-cat" className="block text-xs font-semibold text-gray-700 mb-1">
                Category *
              </label>
              <select
                id="dest-cat"
                required
                value={form.category_id}
                onChange={(e) => setForm((f) => ({ ...f, category_id: e.target.value }))}
                className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm bg-white"
              >
                <option value="">Select category...</option>
                {categories.map((c) => (
                  <option key={c.category_id} value={c.category_id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="dest-loc" className="block text-xs font-semibold text-gray-700 mb-1">
              Location *
            </label>
            <input
              id="dest-loc"
              type="text"
              required
              value={form.location}
              onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))}
              className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm"
            />
          </div>

          <div>
            <label htmlFor="dest-desc" className="block text-xs font-semibold text-gray-700 mb-1">
              Description *
            </label>
            <textarea
              id="dest-desc"
              rows={3}
              required
              value={form.description}
              onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))}
              className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm"
            />
          </div>

          <div>
            <label htmlFor="dest-img" className="block text-xs font-semibold text-gray-700 mb-1">
              Image URL (https://) *
            </label>
            <input
              id="dest-img"
              type="url"
              required
              value={form.image_url}
              onChange={(e) => setForm((f) => ({ ...f, image_url: e.target.value }))}
              className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="dest-lat" className="block text-xs font-semibold text-gray-700 mb-1">
                Latitude *
              </label>
              <input
                id="dest-lat"
                type="number"
                step="0.0001"
                min="-90"
                max="90"
                required
                value={form.latitude}
                onChange={(e) => setForm((f) => ({ ...f, latitude: e.target.value }))}
                className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm"
              />
            </div>
            <div>
              <label htmlFor="dest-lng" className="block text-xs font-semibold text-gray-700 mb-1">
                Longitude *
              </label>
              <input
                id="dest-lng"
                type="number"
                step="0.0001"
                min="-180"
                max="180"
                required
                value={form.longitude}
                onChange={(e) => setForm((f) => ({ ...f, longitude: e.target.value }))}
                className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm"
              />
            </div>
          </div>

          <div className="flex justify-end gap-3 pt-3 border-t border-gray-100">
            <button
              type="button"
              onClick={() => setModalOpen(false)}
              className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 bg-[#275965] hover:bg-[#1e4852] text-white text-sm font-medium rounded-xl cursor-pointer disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Create Destination'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
