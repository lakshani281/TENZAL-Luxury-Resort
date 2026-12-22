import React, { useState, useEffect, useCallback } from 'react';
import Header from '../components/layout/Header';
import Modal from '../components/common/Modal';
import { useToast } from '../components/common/Toast';
import userApi from '../api/userApi';
import {
  Edit2,
  UserCheck,
  UserX,
  Download,
  AlertCircle,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

const PAGE_LIMIT = 15;

export default function CustomersPage() {
  const { addToast } = useToast();

  const [customers, setCustomers] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 1 });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [activeTab, setActiveTab] = useState('All'); // 'All' | 'Active' | 'Inactive'
  const [page, setPage] = useState(1);

  const [selectedCustomer, setSelectedCustomer] = useState(null);
  const [isDetailsModalOpen, setIsDetailsModalOpen] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [editForm, setEditForm] = useState({ name: '', phone: '', country: '', address: '' });
  const [isSubmitting, setIsSubmitting] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  const loadCustomers = useCallback(async () => {
    setIsLoading(true);
    setError(null);
    try {
      const filters = {
        role: 'guest',
        page,
        limit: PAGE_LIMIT,
      };
      if (activeTab === 'Active') filters.status = 'active';
      if (activeTab === 'Inactive') filters.status = 'inactive';
      if (debouncedSearch) filters.search = debouncedSearch;

      const result = await userApi.getUsersPaginated(filters);
      setCustomers(result.data);
      setPagination(
        result.pagination || {
          page,
          limit: PAGE_LIMIT,
          total: result.data.length,
          totalPages: 1,
        }
      );
    } catch (err) {
      const msg = err.message || 'Failed to load customer list.';
      setError(msg);
      addToast(msg, 'error');
    } finally {
      setIsLoading(false);
    }
  }, [activeTab, debouncedSearch, page, addToast]);

  useEffect(() => {
    loadCustomers();
  }, [loadCustomers]);

  const handleToggleStatus = async (customer) => {
    const newStatus = !customer.is_active;
    try {
      await userApi.updateUserStatus(customer.id, newStatus);
      addToast(
        `Customer ${customer.name} marked as ${newStatus ? 'Active' : 'Inactive'}.`,
        newStatus ? 'success' : 'info'
      );
      loadCustomers();
    } catch (err) {
      addToast(err.message || 'Failed to update customer status.', 'error');
    }
  };

  const escapeCsvCell = (rawValue) => {
    const str = rawValue === undefined || rawValue === null ? '' : String(rawValue);
    const neutralized = /^[=+\-@\t\r]/.test(str) ? `'${str}` : str;
    return `"${neutralized.replace(/"/g, '""')}"`;
  };

  const handleExport = () => {
    const headerRow = ['Customer', 'Email', 'Email Verified', 'Phone', 'Country', 'Status', 'Registered']
      .map(escapeCsvCell)
      .join(',');
    const dataRows = customers.map((c) =>
      [
        c.name,
        c.email,
        c.email_verified ? 'Verified' : 'Unverified',
        c.phone || '',
        c.country || '',
        c.is_active ? 'Active' : 'Inactive',
        c.created_at ? new Date(c.created_at).toLocaleDateString() : '',
      ]
        .map(escapeCsvCell)
        .join(',')
    );
    const csvBody = [headerRow, ...dataRows].join('\r\n');

    const blob = new Blob([csvBody], { type: 'text/csv;charset=utf-8;' });
    const objectUrl = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.setAttribute('href', objectUrl);
    link.setAttribute('download', 'tenzal_resort_customers.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(objectUrl);
    addToast('Customer list exported to CSV successfully.', 'success');
  };

  const openEditModal = (c) => {
    setSelectedCustomer(c);
    setEditForm({
      name: c.name,
      phone: c.phone || '',
      country: c.country || '',
      address: c.address || '',
    });
    setIsEditModalOpen(true);
  };

  const handleSaveCustomer = async (e) => {
    e.preventDefault();
    if (!selectedCustomer) return;
    setIsSubmitting(true);
    try {
      await userApi.updateUser(selectedCustomer.id, editForm);
      addToast(`Customer details for ${editForm.name} updated.`, 'success');
      setIsEditModalOpen(false);
      loadCustomers();
    } catch (err) {
      addToast(err.message || 'Failed to update customer.', 'error');
    } finally {
      setIsSubmitting(false);
    }
  };

  const formatRegisteredDate = (c) => {
    if (c.created_at) {
      const d = new Date(c.created_at);
      if (!Number.isNaN(d.getTime())) {
        return d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
      }
    }
    return '—';
  };

  return (
    <div>
      <Header
        title="Customers"
        subtitle="View registered guest profiles, account status, and resort activity"
        searchPlaceholder="Search customers..."
        onSearchChange={setSearchQuery}
      />

      {/* Action Bar */}
      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 mb-6">
        <div className="inline-flex p-1 bg-gray-100 rounded-2xl border border-gray-200/80">
          {['All', 'Active', 'Inactive'].map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => {
                setActiveTab(tab);
                setPage(1);
              }}
              className={`px-4 py-1.5 text-xs font-semibold rounded-xl transition-all cursor-pointer ${
                activeTab === tab
                  ? 'bg-[#275965] text-white shadow-xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              {tab}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={loadCustomers}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 bg-white border border-gray-200 text-xs font-semibold text-gray-700 rounded-xl hover:bg-gray-50 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>

          <button
            type="button"
            onClick={handleExport}
            className="flex items-center gap-2 px-4 py-2 bg-[#275965] hover:bg-[#1e4852] text-white text-xs font-medium rounded-xl shadow-xs transition-all cursor-pointer shrink-0"
          >
            <Download className="w-4 h-4" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="mb-6 bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm">
            <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadCustomers}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Main Table Card */}
      <div className="bg-white rounded-3xl border border-gray-200/90 shadow-2xs overflow-hidden">
        <div className="p-6 border-b border-gray-100">
          <h3 className="font-serif text-lg font-bold text-gray-900">
            Customers Records
          </h3>
          <p className="text-xs text-gray-400 mt-0.5">
            Select any registered guest to view profile details or manage account status
          </p>
        </div>

        {isLoading ? (
          <div className="p-12 text-center text-gray-400 text-sm">
            <div className="w-8 h-8 border-2 border-[#275965]/20 border-t-[#275965] rounded-full animate-spin mx-auto mb-3" />
            Loading resort guest profiles...
          </div>
        ) : customers.length === 0 ? (
          <div className="p-12 text-center text-gray-400 text-sm">
            No guest customer records found.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="border-b border-gray-100 bg-[#fafaf9]/70 text-gray-500 font-semibold uppercase tracking-wider text-[11px]">
                  <th className="py-3.5 px-6">Customer</th>
                  <th className="py-3.5 px-6">Email</th>
                  <th className="py-3.5 px-6">Account Status</th>
                  <th className="py-3.5 px-6">Registered</th>
                  <th className="py-3.5 px-6">Bookings</th>
                  <th className="py-3.5 px-6">Orders</th>
                  <th className="py-3.5 px-6 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {customers.map((cust) => {
                  const bookings = cust.bookings_count ?? 0;
                  const orders = cust.orders_count ?? 0;

                  return (
                    <tr
                      key={cust.id}
                      className="hover:bg-gray-50/60 transition-colors group text-gray-800"
                    >
                      <td className="py-4 px-6 font-semibold text-gray-900">
                        {cust.name}
                      </td>

                      <td className="py-4 px-6 text-gray-600 font-mono text-[11px]">
                        {cust.email}
                      </td>

                      <td className="py-4 px-6">
                        {cust.is_active ? (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200/70">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Active
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-rose-50 text-rose-700 border border-rose-200/70">
                            <span className="w-1.5 h-1.5 rounded-full bg-rose-500" />
                            Inactive
                          </span>
                        )}
                      </td>

                      <td className="py-4 px-6 text-gray-600 font-medium">
                        {formatRegisteredDate(cust)}
                      </td>

                      <td className="py-4 px-6 text-gray-700 font-medium">
                        {bookings}
                      </td>

                      <td className="py-4 px-6">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-gray-100 text-gray-700 text-[11px] font-medium">
                          <span className="w-1.5 h-1.5 rounded-full bg-gray-400" />
                          {orders}
                        </span>
                      </td>

                      <td className="py-4 px-6 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setSelectedCustomer(cust);
                              setIsDetailsModalOpen(true);
                            }}
                            className="px-2.5 py-1 text-xs text-[#275965] hover:bg-teal-50 rounded-lg transition-colors font-medium cursor-pointer"
                          >
                            Details
                          </button>

                          <button
                            type="button"
                            onClick={() => openEditModal(cust)}
                            className="p-1.5 text-gray-400 hover:text-gray-800 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                            title="Edit Customer"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>

                          <button
                            type="button"
                            onClick={() => handleToggleStatus(cust)}
                            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
                              cust.is_active
                                ? 'text-gray-400 hover:text-rose-600 hover:bg-rose-50'
                                : 'text-gray-400 hover:text-emerald-600 hover:bg-emerald-50'
                            }`}
                            title={cust.is_active ? 'Deactivate Guest' : 'Activate Guest'}
                          >
                            {cust.is_active ? <UserX className="w-3.5 h-3.5" /> : <UserCheck className="w-3.5 h-3.5" />}
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {!isLoading && pagination.total > 0 && (
          <div className="px-6 py-4 border-t border-gray-100 flex flex-wrap items-center justify-between gap-3 text-xs text-gray-500">
            <span>
              Page <strong>{pagination.page}</strong> of <strong>{Math.max(1, pagination.totalPages || 1)}</strong> ·{' '}
              <strong>{pagination.total}</strong> guest{pagination.total === 1 ? '' : 's'}
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-gray-700 font-semibold hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                Previous
              </button>
              <button
                type="button"
                disabled={page >= (pagination.totalPages || 1)}
                onClick={() => setPage((p) => p + 1)}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-gray-200 bg-white text-gray-700 font-semibold hover:bg-gray-50 disabled:opacity-40 cursor-pointer"
              >
                Next
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Customer Profile Details Modal */}
      <Modal
        isOpen={isDetailsModalOpen}
        onClose={() => setIsDetailsModalOpen(false)}
        title="Guest Profile Dossier"
      >
        {selectedCustomer && (
          <div className="space-y-5">
            <div className="flex items-center gap-4 p-4 bg-[#f8f8f6] rounded-2xl border border-gray-200/80">
              <div className="w-12 h-12 rounded-full bg-[#d8b5a0] text-[#4a2e1d] font-bold text-sm flex items-center justify-center shrink-0">
                {selectedCustomer.name
                  .split(' ')
                  .map((n) => n[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </div>
              <div className="min-w-0">
                <h4 className="font-serif text-lg font-bold text-gray-900 truncate">{selectedCustomer.name}</h4>
                <p className="text-xs text-gray-500 truncate">{selectedCustomer.email}</p>
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <span
                    className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-md ${
                      selectedCustomer.email_verified
                        ? 'text-teal-800 bg-teal-100/70'
                        : 'text-amber-800 bg-amber-100/80'
                    }`}
                  >
                    {selectedCustomer.email_verified ? 'Email Verified' : 'Email Unverified'}
                  </span>
                  <span className="text-[10px] text-gray-500">
                    Registered: {formatRegisteredDate(selectedCustomer)}
                  </span>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div className="p-3 bg-white border border-gray-100 rounded-xl">
                <span className="text-gray-400 block mb-0.5">Phone Number</span>
                <span className="font-semibold text-gray-800">{selectedCustomer.phone || 'Not provided'}</span>
              </div>
              <div className="p-3 bg-white border border-gray-100 rounded-xl">
                <span className="text-gray-400 block mb-0.5">Country</span>
                <span className="font-semibold text-gray-800">{selectedCustomer.country || 'Not provided'}</span>
              </div>
              <div className="col-span-2 p-3 bg-white border border-gray-100 rounded-xl">
                <span className="text-gray-400 block mb-0.5">Address</span>
                <span className="font-semibold text-gray-800">{selectedCustomer.address || 'Not provided'}</span>
              </div>
            </div>

            <div className="p-4 bg-teal-50/60 rounded-2xl border border-teal-100 text-xs text-teal-900 flex justify-between">
              <div>
                <span className="text-gray-500 block">Total Room Bookings</span>
                <span className="font-serif text-lg font-bold text-[#1e4852]">{selectedCustomer.bookings_count ?? 0}</span>
              </div>
              <div>
                <span className="text-gray-500 block">Food Orders</span>
                <span className="font-serif text-lg font-bold text-[#1e4852]">{selectedCustomer.orders_count ?? 0}</span>
              </div>
              <div>
                <span className="text-gray-500 block">Account Status</span>
                <span
                  className={`font-serif text-sm font-bold ${
                    selectedCustomer.is_active ? 'text-emerald-700' : 'text-rose-700'
                  }`}
                >
                  {selectedCustomer.is_active ? 'Active' : 'Inactive'}
                </span>
              </div>
            </div>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => setIsDetailsModalOpen(false)}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 text-xs font-semibold rounded-xl cursor-pointer"
              >
                Close Dossier
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Edit Customer Modal */}
      <Modal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        title={`Edit Guest: ${selectedCustomer?.name}`}
      >
        <form onSubmit={handleSaveCustomer} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-1">
              Guest Name
            </label>
            <input
              type="text"
              required
              value={editForm.name}
              onChange={(e) => setEditForm({ ...editForm, name: e.target.value })}
              className="w-full px-3.5 py-2 text-sm bg-white rounded-xl border border-gray-200"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-1">
                Phone Number
              </label>
              <input
                type="text"
                value={editForm.phone}
                onChange={(e) => setEditForm({ ...editForm, phone: e.target.value })}
                className="w-full px-3.5 py-2 text-sm bg-white rounded-xl border border-gray-200"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-1">
                Country
              </label>
              <input
                type="text"
                value={editForm.country}
                onChange={(e) => setEditForm({ ...editForm, country: e.target.value })}
                className="w-full px-3.5 py-2 text-sm bg-white rounded-xl border border-gray-200"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-gray-700 mb-1">
              Address
            </label>
            <input
              type="text"
              value={editForm.address}
              onChange={(e) => setEditForm({ ...editForm, address: e.target.value })}
              className="w-full px-3.5 py-2 text-sm bg-white rounded-xl border border-gray-200"
            />
          </div>

          <div className="flex justify-end gap-3 pt-4 border-t border-gray-100">
            <button
              type="button"
              onClick={() => setIsEditModalOpen(false)}
              className="px-4 py-2 border border-gray-200 rounded-xl text-xs font-medium text-gray-600 hover:bg-gray-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 bg-[#275965] hover:bg-[#1e4852] text-white text-xs font-medium rounded-xl shadow-xs cursor-pointer disabled:opacity-60"
            >
              {isSubmitting ? 'Saving...' : 'Save Changes'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
