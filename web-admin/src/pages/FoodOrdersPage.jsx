import React, { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import Header from '../components/layout/Header';
import OrderStatusBadge from '../components/food/OrderStatusBadge';
import OrderCancellationModal from '../components/food/OrderCancellationModal';
import OrderHistoryModal from '../components/food/OrderHistoryModal';
import { useToast } from '../components/common/Toast';
import { useAuth } from '../context/AuthContext';
import { foodOrderApi } from '../api/foodOrderApi';
import api from '../api/client';
import { formatLkr } from '../utils/currency';
import {
  ShoppingBag,
  Clock,
  ChefHat,
  Bike,
  CheckCircle2,
  XCircle,
  AlertCircle,
  RefreshCw,
  Search,
  Calendar,
  BedDouble,
  MessageSquare,
  History,
  Copy,
  Check,
  LayoutGrid,
  List,
  ShieldAlert,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

const PAGE_LIMIT = 15;

function formatOrderDateTime(val) {
  if (!val) return 'N/A';
  try {
    const d = new Date(val);
    return d.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return String(val);
  }
}

export default function FoodOrdersPage() {
  const toast = useToast();
  const { user, isAuthenticated, logout } = useAuth();
  const userRole = String(user?.role || '').toLowerCase();
  const isAuthorizedRole = isAuthenticated && ['staff', 'admin'].includes(userRole);

  // Orders & Stats State
  const [orders, setOrders] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, limit: PAGE_LIMIT, total: 0, totalPages: 1 });
  const [stats, setStats] = useState({
    total_orders: 0,
    pending_orders: 0,
    in_kitchen_orders: 0,
    out_for_delivery_orders: 0,
    delivered_orders: 0,
    cancelled_orders: 0,
  });
  const [rooms, setRooms] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [apiError, setApiError] = useState(null);

  // Server-side Filters & Pagination
  const [activeTab, setActiveTab] = useState('All');
  const [searchQuery, setSearchQuery] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [roomFilter, setRoomFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [page, setPage] = useState(1);

  // View Mode
  const [viewMode, setViewMode] = useState('cards');

  // Modals & Actions
  const [cancellingOrder, setCancellingOrder] = useState(null);
  const [historyOrder, setHistoryOrder] = useState(null);
  const [isSubmittingCancel, setIsSubmittingCancel] = useState(false);
  const [cancelModalError, setCancelModalError] = useState(null);
  const [actionInProgressId, setActionInProgressId] = useState(null);
  const [copiedCode, setCopiedCode] = useState(null);
  const copyTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setDebouncedSearch(searchQuery.trim());
      setPage(1);
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery]);

  // Load dynamic rooms for filter dropdown
  useEffect(() => {
    if (!isAuthorizedRole) return;
    let active = true;
    api
      .get('/rooms')
      .then((res) => {
        if (active && Array.isArray(res.data?.data)) {
          setRooms(res.data.data);
        }
      })
      .catch(() => {
        // Non-blocking
      });
    return () => {
      active = false;
    };
  }, [isAuthorizedRole]);

  const fetchStats = useCallback(async () => {
    if (!isAuthorizedRole) return;
    try {
      const res = await foodOrderApi.getOrderStats();
      if (res?.data) {
        setStats(res.data);
      }
    } catch {
      // Non-blocking; order list handles main error banner
    }
  }, [isAuthorizedRole]);

  const fetchOrders = useCallback(
    async (isManualRefresh = false) => {
      if (!isAuthorizedRole) {
        setIsLoading(false);
        return;
      }

      if (isManualRefresh) {
        setIsRefreshing(true);
      } else {
        setIsLoading(true);
      }
      setApiError(null);

      try {
        const params = { page, limit: PAGE_LIMIT };
        if (activeTab !== 'All') params.status = activeTab;
        if (debouncedSearch) params.search = debouncedSearch;
        if (roomFilter) params.room_id = roomFilter;
        if (dateFilter) params.date = dateFilter;

        const [ordersRes, statsRes] = await Promise.allSettled([
          foodOrderApi.getOrders(params),
          foodOrderApi.getOrderStats(),
        ]);

        if (ordersRes.status === 'fulfilled') {
          const response = ordersRes.value;
          const ordersList = Array.isArray(response?.data) ? response.data : [];
          setOrders(ordersList);
          if (response?.pagination) {
            setPagination(response.pagination);
          } else {
            const total = response?.total ?? ordersList.length;
            setPagination({
              page,
              limit: PAGE_LIMIT,
              total,
              totalPages: Math.max(1, Math.ceil(total / PAGE_LIMIT)),
            });
          }
        } else {
          throw ordersRes.reason;
        }

        if (statsRes.status === 'fulfilled' && statsRes.value?.data) {
          setStats(statsRes.value.data);
        }
      } catch (err) {
        setApiError(
          err?.message || 'Unable to load food orders. Please check your network connection or try again.'
        );
      } finally {
        setIsLoading(false);
        setIsRefreshing(false);
      }
    },
    [isAuthorizedRole, page, activeTab, debouncedSearch, roomFilter, dateFilter]
  );

  useEffect(() => {
    fetchOrders(false);
  }, [fetchOrders]);

  const handleCopyCode = (code) => {
    if (!code) return;
    navigator.clipboard?.writeText(code);
    setCopiedCode(code);
    toast.info(`Copied ${code} to clipboard`);
    if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    copyTimerRef.current = setTimeout(() => setCopiedCode(null), 2000);
  };

  const handleResetFilters = () => {
    setActiveTab('All');
    setSearchQuery('');
    setDebouncedSearch('');
    setRoomFilter('');
    setDateFilter('');
    setPage(1);
  };

  const applyOrderUpdate = (orderId, nextStatus, updatedData) => {
    const historyEntry = updatedData?.history || null;
    const mergeRow = (o) => {
      if (o.order_id !== orderId) return o;
      const existingHistory = Array.isArray(o.status_history) ? o.status_history : [];
      const nextHistory = historyEntry ? [...existingHistory, historyEntry] : existingHistory;
      return {
        ...o,
        status: updatedData?.status || nextStatus,
        updated_at: updatedData?.updated_at || o.updated_at,
        status_history: nextHistory,
      };
    };

    setOrders((prev) => {
      const updated = prev.map(mergeRow);
      if (activeTab !== 'All' && activeTab.toLowerCase() !== nextStatus.toLowerCase()) {
        return updated.filter((o) => o.order_id !== orderId);
      }
      return updated;
    });
    setHistoryOrder((prev) => (prev && prev.order_id === orderId ? mergeRow(prev) : prev));
  };

  const handleProgressStatus = async (order, nextStatus) => {
    setActionInProgressId(order.order_id);
    try {
      const result = await foodOrderApi.updateOrderStatus(order.order_code, nextStatus);
      toast.success(result.message || `Order ${order.order_code} transitioned to "${nextStatus}".`);
      applyOrderUpdate(order.order_id, nextStatus, result.data);
      fetchStats();
    } catch (err) {
      toast.error(err.message || `Failed to transition order to ${nextStatus}.`);
    } finally {
      setActionInProgressId(null);
    }
  };

  const handleConfirmCancellation = async (reason) => {
    if (!cancellingOrder) return;
    setIsSubmittingCancel(true);
    setCancelModalError(null);

    try {
      const result = await foodOrderApi.updateOrderStatus(cancellingOrder.order_code, 'Cancelled', reason);
      toast.success(`Order ${cancellingOrder.order_code} has been cancelled.`);
      applyOrderUpdate(cancellingOrder.order_id, 'Cancelled', result.data);
      setCancellingOrder(null);
      fetchStats();
    } catch (err) {
      setCancelModalError(
        err.message || 'Failed to cancel order. Please verify that a valid reason is provided.'
      );
    } finally {
      setIsSubmittingCancel(false);
    }
  };

  if (!isAuthenticated) {
    return (
      <div className="space-y-6">
        <Header title="Food Orders Management" subtitle="Resort in-room dining live dashboard" />
        <div className="bg-white rounded-3xl p-12 border border-gray-200/80 shadow-xs text-center max-w-xl mx-auto my-12">
          <div className="w-16 h-16 rounded-2xl bg-amber-50 flex items-center justify-center text-amber-600 mx-auto mb-4">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <h3 className="font-serif text-2xl font-bold text-gray-900 mb-2">Authentication Required</h3>
          <p className="text-gray-500 text-sm mb-6">
            You must be logged in with verified resort staff or administrator credentials to access the Food Orders
            dashboard.
          </p>
          <Link
            to="/login"
            className="inline-flex items-center gap-2 px-6 py-3 bg-[#245d6a] hover:bg-[#18424b] text-white text-xs font-semibold rounded-xl transition-all shadow-xs"
          >
            Go to Staff Login &rarr;
          </Link>
        </div>
      </div>
    );
  }

  if (!isAuthorizedRole) {
    return (
      <div className="space-y-6">
        <Header title="Food Orders Management" subtitle="Resort in-room dining live dashboard" />
        <div className="bg-white rounded-3xl p-12 border border-gray-200/80 shadow-xs text-center max-w-xl mx-auto my-12">
          <div className="w-16 h-16 rounded-2xl bg-rose-50 flex items-center justify-center text-rose-600 mx-auto mb-4">
            <ShieldAlert className="w-8 h-8" />
          </div>
          <span className="px-3 py-1 rounded-full text-xs font-semibold uppercase tracking-wider bg-rose-50 text-rose-700 border border-rose-200 mb-3 inline-block">
            Access Restricted
          </span>
          <h3 className="font-serif text-2xl font-bold text-gray-900 mb-2">Staff & Admin Access Only</h3>
          <p className="text-gray-500 text-sm leading-relaxed mb-6">
            Your current account role (<strong className="capitalize text-gray-800">{userRole || 'Guest'}</strong>)
            does not have permission to view or manage kitchen orders.
          </p>
          <button
            type="button"
            onClick={() => logout()}
            className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#245d6a] hover:bg-[#18424b] text-white text-xs font-semibold rounded-xl transition-colors cursor-pointer"
          >
            Sign Out
          </button>
        </div>
      </div>
    );
  }

  const overviewCounts = {
    total: Number(stats.total_orders ?? 0),
    pending: Number(stats.pending_orders ?? 0),
    inKitchen: Number(stats.in_kitchen_orders ?? 0),
    outForDelivery: Number(stats.out_for_delivery_orders ?? 0),
    delivered: Number(stats.delivered_orders ?? 0),
    cancelled: Number(stats.cancelled_orders ?? 0),
  };

  const hasActiveFilters = Boolean(searchQuery || roomFilter || dateFilter || activeTab !== 'All');

  return (
    <div className="space-y-6">
      <Header
        title="Food Orders Management"
        subtitle="Live in-room dining kitchen orders, status workflow, and delivery tracking"
      />

      {/* Order Overview Cards (Server-side totals across all orders) */}
      <section aria-label="Order Overview">
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
          <button
            type="button"
            onClick={() => {
              setActiveTab('All');
              setPage(1);
            }}
            className={`p-5 rounded-3xl border text-left transition-all cursor-pointer ${
              activeTab === 'All'
                ? 'bg-white border-[#275965] ring-2 ring-[#275965]/20 shadow-md'
                : 'bg-white border-gray-200/80 hover:border-gray-300 shadow-2xs'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wider text-gray-400 uppercase">Total Orders</span>
              <div className="w-8 h-8 rounded-xl bg-gray-100 flex items-center justify-center text-gray-600">
                <ShoppingBag className="w-4 h-4" />
              </div>
            </div>
            <p className="text-3xl font-bold text-gray-900 mt-2 font-serif">{overviewCounts.total}</p>
            <p className="text-[11px] text-gray-500 mt-1">All resort orders</p>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('Pending');
              setPage(1);
            }}
            className={`p-5 rounded-3xl border text-left transition-all cursor-pointer ${
              activeTab === 'Pending'
                ? 'bg-amber-50/50 border-amber-400 ring-2 ring-amber-300/40 shadow-md'
                : 'bg-white border-gray-200/80 hover:border-amber-200 shadow-2xs'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wider text-amber-700 uppercase">Pending</span>
              <div className="w-8 h-8 rounded-xl bg-amber-100 flex items-center justify-center text-amber-700">
                <Clock className="w-4 h-4" />
              </div>
            </div>
            <p className="text-3xl font-bold text-amber-900 mt-2 font-serif">{overviewCounts.pending}</p>
            <p className="text-[11px] text-amber-700/80 mt-1">Awaiting kitchen accept</p>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('In Kitchen');
              setPage(1);
            }}
            className={`p-5 rounded-3xl border text-left transition-all cursor-pointer ${
              activeTab === 'In Kitchen'
                ? 'bg-blue-50/50 border-blue-400 ring-2 ring-blue-300/40 shadow-md'
                : 'bg-white border-gray-200/80 hover:border-blue-200 shadow-2xs'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wider text-blue-700 uppercase">In Kitchen</span>
              <div className="w-8 h-8 rounded-xl bg-blue-100 flex items-center justify-center text-blue-700">
                <ChefHat className="w-4 h-4" />
              </div>
            </div>
            <p className="text-3xl font-bold text-blue-900 mt-2 font-serif">{overviewCounts.inKitchen}</p>
            <p className="text-[11px] text-blue-700/80 mt-1">Preparing dishes</p>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('Out for Delivery');
              setPage(1);
            }}
            className={`p-5 rounded-3xl border text-left transition-all cursor-pointer ${
              activeTab === 'Out for Delivery'
                ? 'bg-purple-50/50 border-purple-400 ring-2 ring-purple-300/40 shadow-md'
                : 'bg-white border-gray-200/80 hover:border-purple-200 shadow-2xs'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wider text-purple-700 uppercase">Out for Delivery</span>
              <div className="w-8 h-8 rounded-xl bg-purple-100 flex items-center justify-center text-purple-700">
                <Bike className="w-4 h-4" />
              </div>
            </div>
            <p className="text-3xl font-bold text-purple-900 mt-2 font-serif">{overviewCounts.outForDelivery}</p>
            <p className="text-[11px] text-purple-700/80 mt-1">En route to room</p>
          </button>

          <button
            type="button"
            onClick={() => {
              setActiveTab('Delivered');
              setPage(1);
            }}
            className={`p-5 rounded-3xl border text-left transition-all cursor-pointer ${
              activeTab === 'Delivered'
                ? 'bg-emerald-50/50 border-emerald-400 ring-2 ring-emerald-300/40 shadow-md'
                : 'bg-white border-gray-200/80 hover:border-emerald-200 shadow-2xs'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-[11px] font-semibold tracking-wider text-emerald-700 uppercase">Delivered</span>
              <div className="w-8 h-8 rounded-xl bg-emerald-100 flex items-center justify-center text-emerald-700">
                <CheckCircle2 className="w-4 h-4" />
              </div>
            </div>
            <p className="text-3xl font-bold text-emerald-900 mt-2 font-serif">{overviewCounts.delivered}</p>
            <p className="text-[11px] text-emerald-700/80 mt-1">Successfully fulfilled</p>
          </button>
        </div>
      </section>

      {/* Status Tabs & Search / Filter Toolbar */}
      <section className="bg-white p-4 sm:p-5 rounded-3xl border border-gray-200/80 shadow-2xs space-y-4">
        <div className="flex items-center justify-between gap-3 flex-wrap border-b border-gray-100 pb-4">
          <div className="flex items-center gap-1.5 overflow-x-auto py-1 max-w-full">
            {[
              { id: 'All', label: 'All Orders', count: overviewCounts.total },
              { id: 'Pending', label: 'Pending', count: overviewCounts.pending },
              { id: 'In Kitchen', label: 'In Kitchen', count: overviewCounts.inKitchen },
              { id: 'Out for Delivery', label: 'Out for Delivery', count: overviewCounts.outForDelivery },
              { id: 'Delivered', label: 'Delivered', count: overviewCounts.delivered },
              { id: 'Cancelled', label: 'Cancelled', count: overviewCounts.cancelled },
            ].map((tab) => {
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setActiveTab(tab.id);
                    setPage(1);
                  }}
                  className={`flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-semibold transition-all shrink-0 cursor-pointer ${
                    isActive
                      ? 'bg-[#275965] text-white shadow-xs'
                      : 'text-gray-600 hover:text-gray-900 hover:bg-gray-100'
                  }`}
                >
                  <span>{tab.label}</span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                      isActive ? 'bg-white/20 text-white' : 'bg-gray-100 text-gray-600'
                    }`}
                  >
                    {tab.count}
                  </span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => fetchOrders(true)}
              disabled={isRefreshing || isLoading}
              className="flex items-center gap-1.5 px-3 py-2 bg-gray-50 hover:bg-gray-100 border border-gray-200 text-gray-700 text-xs font-medium rounded-xl transition-all cursor-pointer disabled:opacity-50"
              title="Refresh order records"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-gray-500 ${isRefreshing ? 'animate-spin' : ''}`} />
              <span className="hidden sm:inline">Refresh</span>
            </button>

            <div className="flex items-center p-1 bg-gray-100 rounded-xl">
              <button
                type="button"
                onClick={() => setViewMode('cards')}
                className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                  viewMode === 'cards' ? 'bg-white text-[#245d6a] shadow-2xs font-semibold' : 'text-gray-500 hover:text-gray-900'
                }`}
                title="Grid Card View"
              >
                <LayoutGrid className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode('table')}
                className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                  viewMode === 'table' ? 'bg-white text-[#245d6a] shadow-2xs font-semibold' : 'text-gray-500 hover:text-gray-900'
                }`}
                title="Detailed Table View"
              >
                <List className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <div className="relative">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              placeholder="Search code, room, or note..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-3 py-2 bg-gray-50 hover:bg-white text-xs text-gray-800 placeholder-gray-400 rounded-xl border border-gray-200 focus:outline-hidden focus:ring-2 focus:ring-[#275965]/20 focus:border-[#275965] transition-all"
            />
          </div>

          <div className="relative">
            <BedDouble className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <select
              value={roomFilter}
              onChange={(e) => {
                setRoomFilter(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-8 py-2 bg-gray-50 hover:bg-white text-xs text-gray-800 rounded-xl border border-gray-200 focus:outline-hidden focus:ring-2 focus:ring-[#275965]/20 focus:border-[#275965] transition-all cursor-pointer appearance-none"
            >
              <option value="">All Resort Rooms</option>
              {rooms.map((r) => (
                <option key={r.id} value={r.id}>
                  Room {r.room_number} — {r.name}
                </option>
              ))}
            </select>
          </div>

          <div className="relative">
            <Calendar className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="date"
              value={dateFilter}
              onChange={(e) => {
                setDateFilter(e.target.value);
                setPage(1);
              }}
              className="w-full pl-9 pr-3 py-2 bg-gray-50 hover:bg-white text-xs text-gray-800 rounded-xl border border-gray-200 focus:outline-hidden focus:ring-2 focus:ring-[#275965]/20 focus:border-[#275965] transition-all cursor-pointer"
            />
          </div>

          <div className="flex items-center gap-2">
            {hasActiveFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="flex-1 py-2 px-3 text-xs font-semibold text-gray-600 bg-gray-100 hover:bg-gray-200 hover:text-gray-900 rounded-xl transition-colors cursor-pointer text-center"
              >
                Clear Filters
              </button>
            )}
            <div className="text-[11px] text-gray-400 self-center ml-auto font-medium">
              {pagination.total} matched
            </div>
          </div>
        </div>
      </section>

      {apiError && (
        <div className="p-4 bg-rose-50 border border-rose-200 rounded-3xl flex items-center justify-between gap-4 text-xs text-rose-800 shadow-2xs">
          <div className="flex items-center gap-3">
            <AlertCircle className="w-5 h-5 text-rose-600 shrink-0" />
            <div>
              <p className="font-semibold text-rose-900">Failed to Retrieve Orders</p>
              <p className="text-rose-700 mt-0.5">{apiError}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => fetchOrders(true)}
            className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white font-semibold rounded-xl transition-colors shrink-0 cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div
              key={i}
              className="bg-white rounded-3xl p-6 border border-gray-200/80 shadow-2xs animate-pulse space-y-4"
            >
              <div className="flex items-center justify-between">
                <div className="w-28 h-5 bg-gray-200 rounded-lg" />
                <div className="w-20 h-5 bg-gray-200 rounded-full" />
              </div>
              <div className="w-3/4 h-6 bg-gray-200 rounded-lg" />
              <div className="space-y-2 py-4 border-y border-gray-100">
                <div className="w-full h-4 bg-gray-100 rounded-sm" />
                <div className="w-5/6 h-4 bg-gray-100 rounded-sm" />
              </div>
              <div className="flex items-center justify-between pt-2">
                <div className="w-24 h-6 bg-gray-200 rounded-lg" />
                <div className="w-20 h-8 bg-gray-200 rounded-xl" />
              </div>
            </div>
          ))}
        </div>
      ) : orders.length === 0 ? (
        <div className="bg-white rounded-3xl p-12 border border-gray-200/80 shadow-2xs text-center max-w-lg mx-auto my-8 space-y-3">
          <div className="w-16 h-16 rounded-2xl bg-teal-50 flex items-center justify-center text-[#245d6a] mx-auto">
            <ShoppingBag className="w-8 h-8 opacity-70" />
          </div>
          <h3 className="font-serif text-2xl font-bold text-gray-900">No Food Orders Found</h3>
          <p className="text-gray-500 text-xs max-w-md mx-auto leading-relaxed">
            {hasActiveFilters
              ? 'No orders matched your current status or search filters. Try adjusting or clearing your filters.'
              : 'There are currently no dining orders in the resort system. In-room guest orders will appear here automatically.'}
          </p>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={handleResetFilters}
              className="mt-4 px-5 py-2.5 bg-[#245d6a] hover:bg-[#18424b] text-white text-xs font-semibold rounded-xl transition-all cursor-pointer shadow-xs"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : viewMode === 'cards' ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {orders.map((order) => {
            const isBusy = actionInProgressId === order.order_id;
            const items = Array.isArray(order.items) ? order.items : [];

            return (
              <article
                key={order.order_id || order.order_code}
                className="bg-white rounded-3xl border border-gray-200/80 shadow-2xs hover:shadow-md transition-all flex flex-col overflow-hidden"
              >
                <div className="p-5 border-b border-gray-100 bg-[#fbfbfa] flex items-start justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-bold text-gray-900 tracking-wider">
                        {order.order_code}
                      </span>
                      <button
                        type="button"
                        onClick={() => handleCopyCode(order.order_code)}
                        className="text-gray-400 hover:text-gray-700 p-1 rounded-md transition-colors cursor-pointer"
                        title="Copy Order Code"
                      >
                        {copiedCode === order.order_code ? (
                          <Check className="w-3.5 h-3.5 text-emerald-600" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                    </div>
                    <p className="text-[11px] text-gray-400 flex items-center gap-1">
                      <Clock className="w-3 h-3 text-gray-400" />
                      <span>{formatOrderDateTime(order.created_at)}</span>
                    </p>
                  </div>

                  <OrderStatusBadge status={order.status} />
                </div>

                <div className="px-5 py-3.5 border-b border-gray-100 flex items-center gap-2.5 bg-white">
                  <div className="w-8 h-8 rounded-xl bg-teal-50 flex items-center justify-center text-[#245d6a] shrink-0">
                    <BedDouble className="w-4 h-4" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-bold text-gray-900 truncate">
                      {order.room_name || order.room_number || 'Resort Room'}
                    </p>
                    <p className="text-[11px] text-gray-400">
                      Destination: {order.room_number ? `Room ${order.room_number}` : 'Room'}
                    </p>
                  </div>
                </div>

                <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                  <div className="space-y-2">
                    <span className="text-[10px] font-semibold tracking-wider text-gray-400 uppercase block">
                      Order Items ({items.length})
                    </span>
                    <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                      {items.map((item, idx) => (
                        <div
                          key={item.order_detail_id || idx}
                          className="flex items-start justify-between gap-2 text-xs py-1 border-b border-gray-50 last:border-0"
                        >
                          <div className="min-w-0 flex-1">
                            <span className="font-semibold text-gray-800">{item.item_name}</span>
                            <div className="text-[11px] text-gray-400 flex items-center gap-2 mt-0.5">
                              <span>Qty: {item.quantity}</span>
                              <span>•</span>
                              <span>{formatLkr(item.unit_price, { showDecimals: true })} each</span>
                            </div>
                          </div>
                          <span className="font-medium text-gray-900 text-xs shrink-0">
                            {formatLkr(item.line_total || item.unit_price * item.quantity, { showDecimals: true })}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  {order.special_note && (
                    <div className="p-3 bg-amber-50/70 border border-amber-200/70 rounded-2xl text-[11px] text-amber-900 flex items-start gap-2.5">
                      <MessageSquare className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                      <div>
                        <span className="font-semibold block text-[10px] uppercase tracking-wider text-amber-800">
                          Special Instructions:
                        </span>
                        <p className="mt-0.5 italic">{order.special_note}</p>
                      </div>
                    </div>
                  )}

                  <div className="p-3 bg-gray-50 rounded-2xl border border-gray-100 space-y-1 text-xs">
                    <div className="flex items-center justify-between text-gray-500">
                      <span>Subtotal:</span>
                      <span>{formatLkr(order.subtotal, { showDecimals: true })}</span>
                    </div>
                    <div className="flex items-center justify-between text-gray-500">
                      <span>Service Charge (10%):</span>
                      <span>{formatLkr(order.service_charge, { showDecimals: true })}</span>
                    </div>
                    <div className="flex items-center justify-between pt-1 border-t border-gray-200 font-bold text-gray-900">
                      <span>Total Amount:</span>
                      <span className="text-sm text-[#245d6a]">
                        {formatLkr(order.total_amount, { showDecimals: true })}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-4 bg-gray-50/80 border-t border-gray-100 flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setHistoryOrder(order)}
                    className="flex items-center gap-1.5 px-3 py-2 text-gray-600 hover:text-gray-900 hover:bg-gray-200/60 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                    title="Audit trail history"
                  >
                    <History className="w-3.5 h-3.5 text-gray-500" />
                    <span>History</span>
                  </button>

                  <div className="flex items-center gap-2">
                    {order.status === 'Pending' && (
                      <>
                        <button
                          type="button"
                          onClick={() => setCancellingOrder(order)}
                          disabled={isBusy}
                          className="px-3 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleProgressStatus(order, 'In Kitchen')}
                          disabled={isBusy}
                          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#245d6a] hover:bg-[#18424b] text-white text-xs font-semibold transition-all shadow-xs cursor-pointer disabled:opacity-50"
                        >
                          <ChefHat className="w-3.5 h-3.5" />
                          <span>Send to Kitchen</span>
                        </button>
                      </>
                    )}

                    {order.status === 'In Kitchen' && (
                      <>
                        <button
                          type="button"
                          onClick={() => setCancellingOrder(order)}
                          disabled={isBusy}
                          className="px-3 py-2 rounded-xl border border-rose-200 text-rose-700 hover:bg-rose-50 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => handleProgressStatus(order, 'Out for Delivery')}
                          disabled={isBusy}
                          className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white text-xs font-semibold transition-all shadow-xs cursor-pointer disabled:opacity-50"
                        >
                          <Bike className="w-3.5 h-3.5" />
                          <span>Dispatch Delivery</span>
                        </button>
                      </>
                    )}

                    {order.status === 'Out for Delivery' && (
                      <button
                        type="button"
                        onClick={() => handleProgressStatus(order, 'Delivered')}
                        disabled={isBusy}
                        className="flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-all shadow-xs cursor-pointer disabled:opacity-50"
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>Mark Delivered</span>
                      </button>
                    )}

                    {order.status === 'Delivered' && (
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-medium">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                        Fulfilled
                      </span>
                    )}

                    {order.status === 'Cancelled' && (
                      <span className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 text-rose-800 border border-rose-200 text-xs font-medium">
                        <XCircle className="w-3.5 h-3.5 text-rose-600" />
                        Cancelled
                      </span>
                    )}
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      ) : (
        <div className="bg-white rounded-3xl border border-gray-200/80 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-[#fbfbfa] text-gray-500 font-semibold border-b border-gray-200/80 uppercase tracking-wider text-[10px]">
                <tr>
                  <th className="py-4 px-6">Order Code</th>
                  <th className="py-4 px-4">Room / Suite</th>
                  <th className="py-4 px-4">Date & Time</th>
                  <th className="py-4 px-4">Items</th>
                  <th className="py-4 px-4">Total Amount</th>
                  <th className="py-4 px-4">Status</th>
                  <th className="py-4 px-6 text-right">Workflow Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {orders.map((order) => {
                  const items = Array.isArray(order.items) ? order.items : [];
                  const isBusy = actionInProgressId === order.order_id;

                  return (
                    <tr key={order.order_id || order.order_code} className="hover:bg-gray-50/70 transition-colors">
                      <td className="py-4 px-6 font-mono font-bold text-gray-900">
                        <div className="flex items-center gap-1.5">
                          <span>{order.order_code}</span>
                          <button
                            type="button"
                            onClick={() => handleCopyCode(order.order_code)}
                            className="text-gray-400 hover:text-gray-600 cursor-pointer"
                          >
                            <Copy className="w-3 h-3" />
                          </button>
                        </div>
                      </td>

                      <td className="py-4 px-4">
                        <p className="font-semibold text-gray-800 truncate max-w-xs">{order.room_name}</p>
                        <p className="text-[11px] text-gray-400">
                          {order.room_number ? `Room ${order.room_number}` : ''}
                        </p>
                      </td>

                      <td className="py-4 px-4 text-gray-500 whitespace-nowrap">
                        {formatOrderDateTime(order.created_at)}
                      </td>

                      <td className="py-4 px-4">
                        <div className="space-y-0.5 max-w-xs">
                          {items.slice(0, 2).map((item, idx) => (
                            <p key={idx} className="text-gray-700 truncate">
                              <span className="font-semibold text-gray-900">{item.quantity}x</span> {item.item_name}
                            </p>
                          ))}
                          {items.length > 2 && (
                            <span className="text-[10px] text-gray-400 font-medium">+{items.length - 2} more items</span>
                          )}
                        </div>
                      </td>

                      <td className="py-4 px-4 font-bold text-[#245d6a] whitespace-nowrap">
                        {formatLkr(order.total_amount, { showDecimals: true })}
                      </td>

                      <td className="py-4 px-4">
                        <OrderStatusBadge status={order.status} />
                      </td>

                      <td className="py-4 px-6 text-right whitespace-nowrap">
                        <div className="flex items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setHistoryOrder(order)}
                            className="p-1.5 text-gray-400 hover:text-gray-700 hover:bg-gray-100 rounded-lg transition-colors cursor-pointer"
                            title="View order history"
                          >
                            <History className="w-4 h-4" />
                          </button>

                          {order.status === 'Pending' && (
                            <>
                              <button
                                type="button"
                                onClick={() => setCancellingOrder(order)}
                                disabled={isBusy}
                                className="px-2.5 py-1.5 border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleProgressStatus(order, 'In Kitchen')}
                                disabled={isBusy}
                                className="px-3 py-1.5 bg-[#245d6a] hover:bg-[#18424b] text-white rounded-lg text-xs font-semibold cursor-pointer shadow-xs disabled:opacity-50"
                              >
                                Accept
                              </button>
                            </>
                          )}

                          {order.status === 'In Kitchen' && (
                            <>
                              <button
                                type="button"
                                onClick={() => setCancellingOrder(order)}
                                disabled={isBusy}
                                className="px-2.5 py-1.5 border border-rose-200 text-rose-700 hover:bg-rose-50 rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                onClick={() => handleProgressStatus(order, 'Out for Delivery')}
                                disabled={isBusy}
                                className="px-3 py-1.5 bg-purple-700 hover:bg-purple-800 text-white rounded-lg text-xs font-semibold cursor-pointer shadow-xs disabled:opacity-50"
                              >
                                Dispatch
                              </button>
                            </>
                          )}

                          {order.status === 'Out for Delivery' && (
                            <button
                              type="button"
                              onClick={() => handleProgressStatus(order, 'Delivered')}
                              disabled={isBusy}
                              className="px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-semibold cursor-pointer shadow-xs disabled:opacity-50"
                            >
                              Deliver
                            </button>
                          )}

                          {order.status === 'Delivered' && (
                            <span className="text-emerald-700 text-xs font-medium">Completed</span>
                          )}

                          {order.status === 'Cancelled' && (
                            <span className="text-rose-700 text-xs font-medium">Cancelled</span>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Server-side Pagination */}
      {!isLoading && pagination.total > 0 && (
        <div className="bg-white rounded-2xl border border-gray-200/80 px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 text-xs text-gray-500">
          <span>
            Page <strong>{pagination.page}</strong> of <strong>{Math.max(1, pagination.totalPages || 1)}</strong> ·{' '}
            <strong>{pagination.total}</strong> order{pagination.total === 1 ? '' : 's'}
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

      <OrderCancellationModal
        isOpen={Boolean(cancellingOrder)}
        order={cancellingOrder}
        onClose={() => {
          setCancellingOrder(null);
          setCancelModalError(null);
        }}
        onConfirm={handleConfirmCancellation}
        isSubmitting={isSubmittingCancel}
        apiError={cancelModalError}
      />

      <OrderHistoryModal
        isOpen={Boolean(historyOrder)}
        order={historyOrder}
        onClose={() => setHistoryOrder(null)}
      />
    </div>
  );
}
