import React from 'react';
import { Search } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';

export default function Header({
  title,
  subtitle,
  searchPlaceholder = 'Search records...',
  searchValue,
  onSearchChange,
}) {
  const { user } = useAuth();
  const initials = (user?.name || 'NP')
    .split(' ')
    .map((part) => part[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  return (
    <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 mb-6 border-b border-gray-200/80">
      <div className="min-w-0">
        <h2 className="font-serif text-2xl sm:text-3xl font-bold text-gray-900 tracking-tight">
          {title}
        </h2>
        {subtitle && <p className="text-sm text-gray-600 mt-1">{subtitle}</p>}
      </div>

      <div className="flex items-center gap-3 sm:gap-4 self-stretch md:self-auto justify-end">
        {/* Render search bar ONLY when the active page actually supports search */}
        {typeof onSearchChange === 'function' && (
          <div className="relative flex-1 md:flex-none md:w-72">
            <Search className="w-4 h-4 text-gray-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label={searchPlaceholder}
              placeholder={searchPlaceholder}
              {...(searchValue !== undefined ? { value: searchValue } : {})}
              onChange={(e) => onSearchChange(e.target.value)}
              className="w-full pl-9 pr-4 py-2 bg-white text-sm text-gray-800 placeholder-gray-500 rounded-xl border border-gray-200 shadow-2xs focus:outline-hidden focus:ring-2 focus:ring-[#275965]/20 focus:border-[#275965] transition-all"
            />
          </div>
        )}

        {/* User Badge */}
        <div className="flex items-center gap-3 pl-1 shrink-0">
          <div className="w-10 h-10 rounded-full bg-[#d8b5a0] text-[#4a2e1d] font-semibold flex items-center justify-center text-sm shadow-xs">
            {initials}
          </div>
          <div className="hidden lg:block text-left">
            <p className="text-sm font-semibold text-gray-900 leading-tight">
              {user?.name || 'Staff User'}
            </p>
            <p className="text-xs text-gray-500 capitalize">
              {user?.role || 'Administrator'}
            </p>
          </div>
        </div>
      </div>
    </header>
  );
}
