import React, { useState, useEffect, useCallback } from 'react';
import {
  Plus,
  Edit3,
  Power,
  Sparkles,
  UtensilsCrossed,
  FolderKanban,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import Header from '../components/layout/Header';
import Modal from '../components/common/Modal';
import { useToast } from '../components/common/Toast';
import { useAuth } from '../context/AuthContext';
import foodMenuApi from '../api/foodMenuApi';
import { formatLkr } from '../utils/currency';

const EMPTY_ITEM_FORM = {
  category_id: '',
  name: '',
  subtitle: '',
  description: '',
  price: '',
  prep_time_minutes: '20',
  image_url: 'https://images.unsplash.com/photo-1546069901-ba9599a7e63c?auto=format&fit=crop&w=800&q=80',
  is_available: true,
  is_special: false,
  special_badge: '',
  ingredientsText: '',
};

const EMPTY_CATEGORY_FORM = {
  name: '',
  slug: '',
  description: '',
  display_order: '0',
  is_active: true,
};

export default function FoodMenuPage() {
  const { user } = useAuth();
  const { success, error: toastError } = useToast();
  const isAdmin = String(user?.role || '').toLowerCase() === 'admin';

  const [activeTab, setActiveTab] = useState('items'); // 'items' | 'categories'
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  // Filters & pagination
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [availabilityFilter, setAvailabilityFilter] = useState('all');
  const [page, setPage] = useState(1);
  const [pagination, setPagination] = useState({ total: 0, totalPages: 1, limit: 12 });

  // Item modal state
  const [itemModalOpen, setItemModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [itemForm, setItemForm] = useState(EMPTY_ITEM_FORM);
  const [savingItem, setSavingItem] = useState(false);

  // Category modal state
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [catForm, setCatForm] = useState(EMPTY_CATEGORY_FORM);
  const [savingCategory, setSavingCategory] = useState(false);

  // Confirmation modal state
  const [confirmAction, setConfirmAction] = useState(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError('');
    try {
      const [catList, itemRes] = await Promise.all([
        foodMenuApi.getCategories({ all: true }),
        foodMenuApi.getItems({
          category_id: categoryFilter,
          available: availabilityFilter,
          search,
          page,
          limit: 12,
        }),
      ]);
      setCategories(Array.isArray(catList) ? catList : []);
      setItems(Array.isArray(itemRes?.data) ? itemRes.data : []);
      setPagination({
        total: Number(itemRes?.total ?? itemRes?.count ?? 0),
        totalPages: Number(itemRes?.totalPages || 1),
        limit: Number(itemRes?.limit || 12),
      });
    } catch (err) {
      setLoadError(err.message || 'Failed to load food menu catalog.');
    } finally {
      setLoading(false);
    }
  }, [categoryFilter, availabilityFilter, search, page]);

  useEffect(() => {
    const timer = setTimeout(() => {
      loadData();
    }, 180);
    return () => clearTimeout(timer);
  }, [loadData]);

  const openCreateItem = () => {
    setEditingItem(null);
    setItemForm({
      ...EMPTY_ITEM_FORM,
      category_id: categories[0]?.category_id ? String(categories[0].category_id) : '',
    });
    setItemModalOpen(true);
  };

  const openEditItem = (item) => {
    setEditingItem(item);
    setItemForm({
      category_id: String(item.category_id || ''),
      name: item.name || '',
      subtitle: item.subtitle || '',
      description: item.description || '',
      price: String(item.price ?? ''),
      prep_time_minutes: String(item.prep_time_minutes ?? 20),
      image_url: item.image_url || '',
      is_available: Boolean(item.is_available),
      is_special: Boolean(item.is_special),
      special_badge: item.special_badge || '',
      ingredientsText: Array.isArray(item.ingredients) ? item.ingredients.join(', ') : '',
    });
    setItemModalOpen(true);
  };

  const handleSaveItem = async (e) => {
    e.preventDefault();
    if (!itemForm.category_id) {
      toastError('Please select a category.');
      return;
    }
    const priceNum = Number(itemForm.price);
    if (!Number.isFinite(priceNum) || priceNum < 0) {
      toastError('Please enter a valid price in LKR.');
      return;
    }

    const payload = {
      category_id: Number(itemForm.category_id),
      name: itemForm.name.trim(),
      subtitle: itemForm.subtitle.trim() || null,
      description: itemForm.description.trim(),
      price: priceNum,
      prep_time_minutes: Number(itemForm.prep_time_minutes) || 20,
      image_url: itemForm.image_url.trim(),
      is_available: Boolean(itemForm.is_available),
      is_special: Boolean(itemForm.is_special),
      special_badge: itemForm.is_special ? itemForm.special_badge.trim() || "Chef's Special" : null,
      ingredients: itemForm.ingredientsText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    };

    setSavingItem(true);
    try {
      if (editingItem) {
        await foodMenuApi.updateItem(editingItem.item_id, payload);
        success(`Updated "${payload.name}"`);
      } else {
        await foodMenuApi.createItem(payload);
        success(`Added "${payload.name}" to the menu`);
      }
      setItemModalOpen(false);
      await loadData();
    } catch (err) {
      toastError(err.message || 'Failed to save menu item.');
    } finally {
      setSavingItem(false);
    }
  };

  const openCreateCategory = () => {
    setEditingCategory(null);
    setCatForm({ ...EMPTY_CATEGORY_FORM, display_order: String(categories.length + 1) });
    setCatModalOpen(true);
  };

  const openEditCategory = (cat) => {
    setEditingCategory(cat);
    setCatForm({
      name: cat.name || '',
      slug: cat.slug || '',
      description: cat.description || '',
      display_order: String(cat.display_order ?? 0),
      is_active: Boolean(cat.is_active),
    });
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (e) => {
    e.preventDefault();
    const payload = {
      name: catForm.name.trim(),
      ...(catForm.slug.trim() ? { slug: catForm.slug.trim() } : {}),
      description: catForm.description.trim() || null,
      display_order: Number(catForm.display_order) || 0,
      is_active: Boolean(catForm.is_active),
    };

    setSavingCategory(true);
    try {
      if (editingCategory) {
        await foodMenuApi.updateCategory(editingCategory.category_id, payload);
        success(`Updated category "${payload.name}"`);
      } else {
        await foodMenuApi.createCategory(payload);
        success(`Created category "${payload.name}"`);
      }
      setCatModalOpen(false);
      await loadData();
    } catch (err) {
      toastError(err.message || 'Failed to save category.');
    } finally {
      setSavingCategory(false);
    }
  };

  const executeConfirmedToggle = async () => {
    if (!confirmAction) return;
    setConfirmBusy(true);
    try {
      if (confirmAction.type === 'item-availability') {
        await foodMenuApi.updateItemAvailability(confirmAction.id, confirmAction.nextValue);
        success(
          confirmAction.nextValue
            ? `"${confirmAction.label}" is now available for ordering.`
            : `"${confirmAction.label}" marked as sold out.`
        );
      } else if (confirmAction.type === 'category-status') {
        await foodMenuApi.updateCategoryStatus(confirmAction.id, confirmAction.nextValue);
        success(
          confirmAction.nextValue
            ? `Category "${confirmAction.label}" activated.`
            : `Category "${confirmAction.label}" deactivated.`
        );
      }
      setConfirmAction(null);
      await loadData();
    } catch (err) {
      toastError(err.message || 'Failed to update status.');
    } finally {
      setConfirmBusy(false);
    }
  };

  return (
    <div>
      <Header
        title="Food Menu Management"
        subtitle="Manage in-room dining categories, dishes, LKR pricing, availability, and daily specials"
        searchPlaceholder="Search dishes by name or description..."
        searchValue={search}
        onSearchChange={(val) => {
          setSearch(val);
          setPage(1);
        }}
      />

      {/* Top Controls */}
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6">
        <div className="inline-flex bg-white border border-gray-200 rounded-xl p-1">
          <button
            type="button"
            onClick={() => setActiveTab('items')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              activeTab === 'items' ? 'bg-[#275965] text-white' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <UtensilsCrossed className="w-4 h-4" />
            Menu Items ({pagination.total})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('categories')}
            className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors cursor-pointer ${
              activeTab === 'categories' ? 'bg-[#275965] text-white' : 'text-gray-600 hover:text-gray-900'
            }`}
          >
            <FolderKanban className="w-4 h-4" />
            Categories ({categories.length})
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={loadData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-gray-200 rounded-xl text-sm text-gray-700 hover:bg-gray-50 cursor-pointer"
          >
            <RefreshCw className="w-4 h-4" />
            Refresh
          </button>
          {isAdmin && activeTab === 'items' && (
            <button
              type="button"
              onClick={openCreateItem}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#275965] hover:bg-[#1e4852] text-white text-sm font-medium rounded-xl shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Menu Item
            </button>
          )}
          {isAdmin && activeTab === 'categories' && (
            <button
              type="button"
              onClick={openCreateCategory}
              className="inline-flex items-center gap-2 px-4 py-2 bg-[#275965] hover:bg-[#1e4852] text-white text-sm font-medium rounded-xl shadow-xs cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Category
            </button>
          )}
        </div>
      </div>

      {loadError && (
        <div role="alert" className="mb-6 p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-700 text-sm">
          {loadError}
        </div>
      )}

      {activeTab === 'items' ? (
        <>
          {/* Filters */}
          <div className="flex flex-wrap items-center gap-3 mb-5">
            <select
              aria-label="Filter by category"
              value={categoryFilter}
              onChange={(e) => {
                setCategoryFilter(e.target.value);
                setPage(1);
              }}
              className="px-3.5 py-2 bg-white border border-gray-200 rounded-xl text-sm text-gray-700"
            >
              <option value="all">All Categories</option>
              {categories.map((cat) => (
                <option key={cat.category_id} value={cat.category_id}>
                  {cat.name} {!cat.is_active ? '(Inactive)' : ''}
                </option>
              ))}
            </select>

            <select
              aria-label="Filter by availability"
              value={availabilityFilter}
              onChange={(e) => {
                setAvailabilityFilter(e.target.value);
                setPage(1);
              }}
              className="px-3.5 py-2 bg-white border border-gray-200 rounded-xl text-sm text-gray-700"
            >
              <option value="all">All Availability</option>
              <option value="true">Available Only</option>
              <option value="false">Sold Out Only</option>
            </select>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {[1, 2, 3, 4, 5, 6].map((n) => (
                <div key={n} className="h-64 bg-white rounded-2xl border border-gray-200 animate-pulse" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="bg-white rounded-3xl border border-gray-200 p-12 text-center">
              <UtensilsCrossed className="w-10 h-10 text-gray-400 mx-auto mb-3" />
              <p className="font-serif text-lg font-semibold text-gray-800">No menu items found</p>
              <p className="text-sm text-gray-500 mt-1">Adjust your search filters or add a new dish.</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
                {items.map((item) => (
                  <div
                    key={item.item_id}
                    className="bg-white rounded-2xl border border-gray-200 overflow-hidden flex flex-col shadow-2xs"
                  >
                    <div className="relative h-40 bg-gray-100">
                      <img
                        src={item.image_url}
                        alt={item.name}
                        className="w-full h-full object-cover"
                      />
                      <div className="absolute top-3 left-3 flex flex-wrap gap-1.5">
                        <span
                          className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                            item.is_available
                              ? 'bg-emerald-600 text-white'
                              : 'bg-rose-600 text-white'
                          }`}
                        >
                          {item.is_available ? 'Available' : 'Sold Out'}
                        </span>
                        {item.is_special && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-semibold bg-amber-500 text-white">
                            <Sparkles className="w-3 h-3" />
                            {item.special_badge || 'Special'}
                          </span>
                        )}
                      </div>
                    </div>

                    <div className="p-4 flex-1 flex flex-col">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[11px] font-semibold uppercase tracking-wider text-[#275965]">
                            {item.category_name}
                          </span>
                          <h3 className="font-serif text-lg font-bold text-gray-900 leading-snug mt-0.5">
                            {item.name}
                          </h3>
                        </div>
                        <span className="font-semibold text-sm text-gray-900 whitespace-nowrap">
                          {formatLkr(item.price)}
                        </span>
                      </div>

                      <p className="text-xs text-gray-600 mt-2 line-clamp-2 flex-1">{item.description}</p>

                      <div className="mt-4 pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
                        <span className="text-xs text-gray-500">{item.prep_time_minutes} min prep</span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setConfirmAction({
                                type: 'item-availability',
                                id: item.item_id,
                                label: item.name,
                                nextValue: !item.is_available,
                              })
                            }
                            className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium border cursor-pointer ${
                              item.is_available
                                ? 'border-amber-200 text-amber-800 bg-amber-50 hover:bg-amber-100'
                                : 'border-emerald-200 text-emerald-800 bg-emerald-50 hover:bg-emerald-100'
                            }`}
                          >
                            <Power className="w-3.5 h-3.5" />
                            {item.is_available ? 'Mark Sold Out' : 'Mark Available'}
                          </button>

                          {isAdmin && (
                            <button
                              type="button"
                              onClick={() => openEditItem(item)}
                              aria-label={`Edit ${item.name}`}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-gray-100 text-gray-700 hover:bg-gray-200 cursor-pointer"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Edit
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {pagination.totalPages > 1 && (
                <div className="mt-6 flex items-center justify-between bg-white px-4 py-3 rounded-2xl border border-gray-200">
                  <span className="text-xs text-gray-600">
                    Page {page} of {pagination.totalPages} ({pagination.total} items)
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-lg disabled:opacity-40 cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                      Prev
                    </button>
                    <button
                      type="button"
                      disabled={page >= pagination.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium border border-gray-200 rounded-lg disabled:opacity-40 cursor-pointer"
                    >
                      Next
                      <ChevronRight className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </>
      ) : (
        <div className="bg-white rounded-3xl border border-gray-200 overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[640px]">
            <thead>
              <tr className="border-b border-gray-100 text-xs font-semibold uppercase tracking-wider text-gray-600 bg-gray-50/70">
                <th className="py-3.5 px-5">Order</th>
                <th className="py-3.5 px-5">Category</th>
                <th className="py-3.5 px-5">Slug</th>
                <th className="py-3.5 px-5">Dishes</th>
                <th className="py-3.5 px-5">Status</th>
                {isAdmin && <th className="py-3.5 px-5 text-right">Actions</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-sm">
              {categories.map((cat) => (
                <tr key={cat.category_id} className="hover:bg-gray-50/60">
                  <td className="py-3.5 px-5 text-gray-600">{cat.display_order}</td>
                  <td className="py-3.5 px-5">
                    <p className="font-semibold text-gray-900">{cat.name}</p>
                    {cat.description && <p className="text-xs text-gray-500 mt-0.5">{cat.description}</p>}
                  </td>
                  <td className="py-3.5 px-5 font-mono text-xs text-gray-600">{cat.slug}</td>
                  <td className="py-3.5 px-5 text-gray-700">{cat.item_count ?? 0}</td>
                  <td className="py-3.5 px-5">
                    <span
                      className={`inline-flex px-2.5 py-1 rounded-full text-xs font-semibold ${
                        cat.is_active ? 'bg-emerald-50 text-emerald-700' : 'bg-gray-100 text-gray-600'
                      }`}
                    >
                      {cat.is_active ? 'Active' : 'Inactive'}
                    </span>
                  </td>
                  {isAdmin && (
                    <td className="py-3.5 px-5 text-right space-x-2">
                      <button
                        type="button"
                        onClick={() => openEditCategory(cat)}
                        className="px-3 py-1.5 rounded-lg text-xs font-medium bg-gray-100 text-gray-700 hover:bg-gray-200 cursor-pointer"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmAction({
                            type: 'category-status',
                            id: cat.category_id,
                            label: cat.name,
                            nextValue: !cat.is_active,
                          })
                        }
                        className="px-3 py-1.5 rounded-lg text-xs font-medium border border-gray-200 text-gray-700 hover:bg-gray-50 cursor-pointer"
                      >
                        {cat.is_active ? 'Deactivate' : 'Activate'}
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Add / Edit Menu Item Modal */}
      <Modal
        isOpen={itemModalOpen}
        onClose={() => setItemModalOpen(false)}
        title={editingItem ? `Edit ${editingItem.name}` : 'Add Menu Item'}
        maxWidth="max-w-xl"
      >
        <form onSubmit={handleSaveItem} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="item-name" className="block text-xs font-semibold text-gray-700 mb-1">
                Dish Name *
              </label>
              <input
                id="item-name"
                type="text"
                required
                value={itemForm.name}
                onChange={(e) => setItemForm((f) => ({ ...f, name: e.target.value }))}
                className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm"
              />
            </div>
            <div>
              <label htmlFor="item-category" className="block text-xs font-semibold text-gray-700 mb-1">
                Category *
              </label>
              <select
                id="item-category"
                required
                value={itemForm.category_id}
                onChange={(e) => setItemForm((f) => ({ ...f, category_id: e.target.value }))}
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

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="item-price" className="block text-xs font-semibold text-gray-700 mb-1">
                Price (LKR) *
              </label>
              <input
                id="item-price"
                type="number"
                min="0"
                step="50"
                required
                value={itemForm.price}
                onChange={(e) => setItemForm((f) => ({ ...f, price: e.target.value }))}
                className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm"
              />
            </div>
            <div>
              <label htmlFor="item-prep" className="block text-xs font-semibold text-gray-700 mb-1">
                Prep Time (mins) *
              </label>
              <input
                id="item-prep"
                type="number"
                min="1"
                max="240"
                required
                value={itemForm.prep_time_minutes}
                onChange={(e) => setItemForm((f) => ({ ...f, prep_time_minutes: e.target.value }))}
                className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm"
              />
            </div>
          </div>

          <div>
            <label htmlFor="item-subtitle" className="block text-xs font-semibold text-gray-700 mb-1">
              Subtitle
            </label>
            <input
              id="item-subtitle"
              type="text"
              value={itemForm.subtitle}
              onChange={(e) => setItemForm((f) => ({ ...f, subtitle: e.target.value }))}
              className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm"
            />
          </div>

          <div>
            <label htmlFor="item-desc" className="block text-xs font-semibold text-gray-700 mb-1">
              Description *
            </label>
            <textarea
              id="item-desc"
              rows={3}
              required
              value={itemForm.description}
              onChange={(e) => setItemForm((f) => ({ ...f, description: e.target.value }))}
              className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm"
            />
          </div>

          <div>
            <label htmlFor="item-img" className="block text-xs font-semibold text-gray-700 mb-1">
              Image URL (https://) *
            </label>
            <input
              id="item-img"
              type="url"
              required
              value={itemForm.image_url}
              onChange={(e) => setItemForm((f) => ({ ...f, image_url: e.target.value }))}
              className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm"
            />
          </div>

          <div>
            <label htmlFor="item-ingredients" className="block text-xs font-semibold text-gray-700 mb-1">
              Ingredients (comma-separated)
            </label>
            <input
              id="item-ingredients"
              type="text"
              value={itemForm.ingredientsText}
              onChange={(e) => setItemForm((f) => ({ ...f, ingredientsText: e.target.value }))}
              placeholder="Ceylon spices, coconut milk, curry leaves"
              className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm"
            />
          </div>

          <div className="flex flex-wrap items-center gap-6 pt-1">
            <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={itemForm.is_available}
                onChange={(e) => setItemForm((f) => ({ ...f, is_available: e.target.checked }))}
              />
              Available for ordering
            </label>
            <label className="inline-flex items-center gap-2 text-sm text-gray-700 cursor-pointer">
              <input
                type="checkbox"
                checked={itemForm.is_special}
                onChange={(e) => setItemForm((f) => ({ ...f, is_special: e.target.checked }))}
              />
              Featured Daily Special
            </label>
          </div>

          {itemForm.is_special && (
            <div>
              <label htmlFor="item-badge" className="block text-xs font-semibold text-gray-700 mb-1">
                Special Badge Label
              </label>
              <input
                id="item-badge"
                type="text"
                value={itemForm.special_badge}
                onChange={(e) => setItemForm((f) => ({ ...f, special_badge: e.target.value }))}
                placeholder="Chef's Special"
                className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm"
              />
            </div>
          )}

          <div className="flex justify-end gap-3 pt-3 border-t border-gray-100">
            <button
              type="button"
              onClick={() => setItemModalOpen(false)}
              className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingItem}
              className="px-5 py-2 bg-[#275965] hover:bg-[#1e4852] text-white text-sm font-medium rounded-xl cursor-pointer disabled:opacity-60"
            >
              {savingItem ? 'Saving...' : editingItem ? 'Save Changes' : 'Create Item'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Add / Edit Category Modal */}
      <Modal
        isOpen={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={editingCategory ? `Edit Category: ${editingCategory.name}` : 'Add Food Category'}
      >
        <form onSubmit={handleSaveCategory} className="space-y-4">
          <div>
            <label htmlFor="cat-name" className="block text-xs font-semibold text-gray-700 mb-1">
              Category Name *
            </label>
            <input
              id="cat-name"
              type="text"
              required
              value={catForm.name}
              onChange={(e) => setCatForm((f) => ({ ...f, name: e.target.value }))}
              className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm"
            />
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label htmlFor="cat-slug" className="block text-xs font-semibold text-gray-700 mb-1">
                Slug (optional)
              </label>
              <input
                id="cat-slug"
                type="text"
                value={catForm.slug}
                onChange={(e) => setCatForm((f) => ({ ...f, slug: e.target.value }))}
                placeholder="auto-generated"
                className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm font-mono"
              />
            </div>
            <div>
              <label htmlFor="cat-order" className="block text-xs font-semibold text-gray-700 mb-1">
                Display Order
              </label>
              <input
                id="cat-order"
                type="number"
                min="0"
                value={catForm.display_order}
                onChange={(e) => setCatForm((f) => ({ ...f, display_order: e.target.value }))}
                className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm"
              />
            </div>
          </div>
          <div>
            <label htmlFor="cat-desc" className="block text-xs font-semibold text-gray-700 mb-1">
              Description
            </label>
            <textarea
              id="cat-desc"
              rows={2}
              value={catForm.description}
              onChange={(e) => setCatForm((f) => ({ ...f, description: e.target.value }))}
              className="w-full px-3.5 py-2 border border-gray-200 rounded-xl text-sm"
            />
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-gray-100">
            <button
              type="button"
              onClick={() => setCatModalOpen(false)}
              className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-xl cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingCategory}
              className="px-5 py-2 bg-[#275965] hover:bg-[#1e4852] text-white text-sm font-medium rounded-xl cursor-pointer disabled:opacity-60"
            >
              {savingCategory ? 'Saving...' : editingCategory ? 'Save Category' : 'Create Category'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Confirmation Dialog */}
      <Modal
        isOpen={Boolean(confirmAction)}
        onClose={() => setConfirmAction(null)}
        title="Confirm Status Change"
      >
        {confirmAction && (
          <div className="space-y-4">
            <p className="text-sm text-gray-700">
              Are you sure you want to {confirmAction.nextValue ? 'activate / enable' : 'deactivate / mark unavailable'}{' '}
              <span className="font-semibold text-gray-900">{confirmAction.label}</span>?
            </p>
            <div className="flex justify-end gap-3 pt-2">
              <button
                type="button"
                onClick={() => setConfirmAction(null)}
                className="px-4 py-2 text-sm text-gray-600 hover:bg-gray-100 rounded-xl cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={confirmBusy}
                onClick={executeConfirmedToggle}
                className="px-5 py-2 bg-[#275965] hover:bg-[#1e4852] text-white text-sm font-medium rounded-xl cursor-pointer disabled:opacity-60"
              >
                {confirmBusy ? 'Updating...' : 'Confirm'}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
