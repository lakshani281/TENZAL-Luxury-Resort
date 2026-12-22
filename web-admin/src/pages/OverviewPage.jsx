import React, { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import Header from '../components/layout/Header';
import StatusBadge from '../components/common/StatusBadge';
import api from '../api/client';
import { foodOrderApi } from '../api/foodOrderApi';
import { formatLkr, formatShortDate } from '../utils/currency';
import {
  BedDouble,
  CalendarDays,
  CheckCircle2,
  Clock,
  RefreshCw,
  AlertCircle,
  ArrowRight,
  UtensilsCrossed,
  Wallet,
  KeyRound,
} from 'lucide-react';

export default function OverviewPage() {
  const [roomStats, setRoomStats] = useState(null);
  const [bookingStats, setBookingStats] = useState(null);
  const [foodStats, setFoodStats] = useState(null);
  const [recentBookings, setRecentBookings] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadOverview = useCallback(async () => {
    setIsLoading(true);
    setError(null);

    const results = await Promise.allSettled([
      api.get('/rooms/stats/overview'),
      api.get('/bookings/stats/overview'),
      api.get('/bookings', { params: { limit: 5, page: 1 } }),
      foodOrderApi.getOrderStats(),
    ]);

    const errors = [];

    if (results[0].status === 'fulfilled') {
      setRoomStats(results[0].value.data?.data || null);
    } else {
      errors.push('room statistics');
    }

    if (results[1].status === 'fulfilled') {
      setBookingStats(results[1].value.data?.data || null);
    } else {
      errors.push('booking statistics');
    }

    if (results[2].status === 'fulfilled') {
      const data = results[2].value.data;
      setRecentBookings(
        Array.isArray(data?.bookings)
          ? data.bookings
          : Array.isArray(data?.data)
          ? data.data
          : []
      );
    } else {
      errors.push('recent bookings');
    }

    if (results[3].status === 'fulfilled') {
      setFoodStats(results[3].value?.data || null);
    } else {
      errors.push('food order statistics');
    }

    if (errors.length > 0) {
      setError(`Unable to load ${errors.join(', ')}. Some dashboard metrics may be incomplete.`);
    }

    setIsLoading(false);
  }, []);

  useEffect(() => {
    loadOverview();
  }, [loadOverview]);

  const totalRooms = roomStats ? Number(roomStats.total_rooms ?? 0) : null;
  const activeRooms = roomStats ? Number(roomStats.active_rooms ?? 0) : 0;
  const maintenanceRooms = roomStats ? Number(roomStats.maintenance_rooms ?? 0) : 0;

  const totalBookings = bookingStats ? Number(bookingStats.total_bookings ?? 0) : null;
  const confirmedBookings = bookingStats ? Number(bookingStats.confirmed_bookings ?? 0) : null;
  const pendingBookings = bookingStats ? Number(bookingStats.pending_bookings ?? 0) : null;
  const checkedInBookings = bookingStats ? Number(bookingStats.checked_in_bookings ?? 0) : 0;
  const todayCheckIns = bookingStats ? Number(bookingStats.today_check_ins ?? 0) : 0;
  const todayCheckOuts = bookingStats ? Number(bookingStats.today_check_outs ?? 0) : 0;
  const bookingRevenue = bookingStats ? Number(bookingStats.total_revenue ?? 0) : null;

  const activeFoodOrders = foodStats
    ? Number(foodStats.pending_orders ?? 0) +
      Number(foodStats.in_kitchen_orders ?? 0) +
      Number(foodStats.out_for_delivery_orders ?? 0)
    : null;
  const foodRevenue = foodStats ? Number(foodStats.total_revenue ?? 0) : null;

  const primaryCards = [
    {
      label: 'Total Rooms',
      value: totalRooms ?? '—',
      sub: roomStats
        ? `${activeRooms} active${maintenanceRooms > 0 ? ` · ${maintenanceRooms} maintenance` : ''}`
        : error
        ? 'Unavailable'
        : 'Loading...',
      icon: BedDouble,
      accent: 'bg-[#245d6a]/10 text-[#245d6a]',
      to: '/rooms',
    },
    {
      label: 'Total Bookings',
      value: totalBookings ?? '—',
      sub: bookingStats
        ? `${todayCheckIns} check-in${todayCheckIns === 1 ? '' : 's'} · ${todayCheckOuts} check-out${todayCheckOuts === 1 ? '' : 's'} today`
        : error
        ? 'Unavailable'
        : 'Loading...',
      icon: CalendarDays,
      accent: 'bg-sky-50 text-sky-700',
      to: '/bookings',
    },
    {
      label: 'Confirmed',
      value: confirmedBookings ?? '—',
      sub: `${checkedInBookings} currently checked in`,
      icon: CheckCircle2,
      accent: 'bg-emerald-50 text-emerald-700',
      to: '/bookings',
    },
    {
      label: 'Pending',
      value: pendingBookings ?? '—',
      sub: 'Awaiting front-desk confirmation',
      icon: Clock,
      accent: 'bg-amber-50 text-amber-700',
      to: '/bookings',
    },
  ];

  const secondaryCards = [
    {
      label: 'In-House Stays',
      value: bookingStats ? checkedInBookings : '—',
      sub: `${todayCheckIns} arriving · ${todayCheckOuts} departing today`,
      icon: KeyRound,
      accent: 'bg-teal-50 text-teal-700',
      to: '/bookings',
    },
    {
      label: 'Active Dining Orders',
      value: activeFoodOrders ?? '—',
      sub: foodStats
        ? `${foodStats.pending_orders ?? 0} pending · ${foodStats.in_kitchen_orders ?? 0} in kitchen · ${foodStats.out_for_delivery_orders ?? 0} delivering`
        : 'Loading...',
      icon: UtensilsCrossed,
      accent: 'bg-purple-50 text-purple-700',
      to: '/food-orders',
    },
    {
      label: 'Booking Revenue',
      value: bookingRevenue !== null ? formatLkr(bookingRevenue) : '—',
      sub: 'Confirmed, in-house & completed stays',
      icon: Wallet,
      accent: 'bg-emerald-50 text-emerald-700',
      to: '/bookings',
    },
    {
      label: 'In-Room Dining Revenue',
      value: foodRevenue !== null ? formatLkr(foodRevenue) : '—',
      sub: foodStats ? `${foodStats.delivered_orders ?? 0} delivered of ${foodStats.total_orders ?? 0} orders` : 'Loading...',
      icon: Wallet,
      accent: 'bg-amber-50 text-amber-700',
      to: '/food-orders',
    },
  ];

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="flex-1">
          <Header
            title="Resort Overview"
            subtitle="Live operational summary across rooms, reservations, and in-room dining"
          />
        </div>
      </div>

      {error && (
        <div className="bg-rose-50 border border-rose-200 text-rose-800 rounded-2xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 text-sm">
            <AlertCircle className="w-5 h-5 text-rose-500 shrink-0" />
            <span>{error}</span>
          </div>
          <button
            type="button"
            onClick={loadOverview}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white border border-rose-200 text-xs font-semibold text-rose-700 hover:bg-rose-100 cursor-pointer shrink-0"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Retry
          </button>
        </div>
      )}

      {/* Primary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {primaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              to={card.to}
              className="bg-white rounded-3xl border border-gray-200/80 p-5 shadow-sm hover:shadow-md hover:border-[#245d6a]/30 transition-all flex items-start justify-between"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                  {card.label}
                </p>
                <p className="font-serif text-3xl font-bold text-gray-900 mt-2">
                  {isLoading ? '...' : card.value}
                </p>
                <p className="text-xs text-gray-500 mt-1">{card.sub}</p>
              </div>
              <div className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 ${card.accent}`}>
                <Icon className="w-5 h-5" />
              </div>
            </Link>
          );
        })}
      </div>

      {/* Operations & Revenue KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {secondaryCards.map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.label}
              to={card.to}
              className="bg-white rounded-3xl border border-gray-200/80 p-5 shadow-xs hover:shadow-md hover:border-[#245d6a]/30 transition-all flex items-start justify-between gap-2"
            >
              <div className="min-w-0">
                <p className="text-xs font-semibold uppercase tracking-wider text-gray-400">
                  {card.label}
                </p>
                <p className="font-serif text-xl sm:text-2xl font-bold text-gray-900 mt-2 truncate">
                  {isLoading ? '...' : card.value}
                </p>
                <p className="text-xs text-gray-500 mt-1">{card.sub}</p>
              </div>
              <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${card.accent}`}>
                <Icon className="w-4 h-4" />
              </div>
            </Link>
          );
        })}
      </div>

      {/* Recent Bookings */}
      <div className="bg-white rounded-3xl border border-gray-200/80 shadow-sm overflow-hidden">
        <div className="px-6 py-4 border-b border-gray-100 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="font-serif text-xl font-bold text-gray-900">Recent Bookings</h3>
            <p className="text-xs text-gray-500 mt-0.5">Latest reservations recorded in the system</p>
          </div>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={loadOverview}
              disabled={isLoading}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gray-50 hover:bg-gray-100 border border-gray-200 text-xs font-semibold text-gray-700 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`} />
              Refresh
            </button>
            <Link
              to="/bookings"
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#245d6a] hover:underline"
            >
              View all bookings
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </div>

        {isLoading ? (
          <div className="p-8 text-center text-sm text-gray-500">Loading recent bookings...</div>
        ) : recentBookings.length === 0 ? (
          <div className="p-8 text-center text-sm text-gray-500">No bookings available.</div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-gray-50/80 text-xs uppercase tracking-wider text-gray-500">
                <tr>
                  <th className="px-6 py-3 font-semibold">Reference</th>
                  <th className="px-6 py-3 font-semibold">Guest</th>
                  <th className="px-6 py-3 font-semibold">Room</th>
                  <th className="px-6 py-3 font-semibold">Dates</th>
                  <th className="px-6 py-3 font-semibold">Total</th>
                  <th className="px-6 py-3 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {recentBookings.map((b) => (
                  <tr key={b.id} className="hover:bg-gray-50/50">
                    <td className="px-6 py-3.5 font-mono text-xs font-semibold text-gray-900">{b.reference}</td>
                    <td className="px-6 py-3.5 text-gray-700">{b.guest_name}</td>
                    <td className="px-6 py-3.5 text-gray-600">
                      {b.room_number ? `Room ${b.room_number}` : `Room #${b.room_id}`}
                    </td>
                    <td className="px-6 py-3.5 text-gray-600 text-xs whitespace-nowrap">
                      {formatShortDate(b.check_in)} → {formatShortDate(b.check_out)}
                    </td>
                    <td className="px-6 py-3.5 font-semibold text-gray-900 whitespace-nowrap">
                      {formatLkr(b.total_amount)}
                    </td>
                    <td className="px-6 py-3.5">
                      <StatusBadge status={b.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
