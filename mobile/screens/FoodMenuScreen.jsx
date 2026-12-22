import React, { useState, useEffect, useCallback, useRef } from 'react';
import {
  StyleSheet,
  Text,
  View,
  Image,
  TouchableOpacity,
  SafeAreaView,
  StatusBar,
  ScrollView,
  Platform,
  Modal,
  TextInput,
  ActivityIndicator,
  RefreshControl,
  KeyboardAvoidingView,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import BottomNavigation from '../components/BottomNavigation';
import {
  getCategories,
  getDailySpecials,
  getFoodItems,
  getMyDeliveryRooms,
  createOrder,
  getOrderTrackingByCode,
  getBatchOrderTracking,
  getMyOrders,
} from '../services/foodApi';
import {
  loadRecentOrders,
  saveOrderReceipt,
  updateOrderStatusInStorage,
  updateBatchOrderStatuses,
} from '../services/orderStorage';
import { isTokenExpired, isSessionInvalidationError } from '../services/authStorage';
import { useAuth } from '../context/AuthContext';

// Soft Coastal Luxury Theme
const THEME = {
  oceanBlue: '#397C91',
  skyBlue: '#DCEEF4',
  creamWhite: '#FFFDF8',
  sandBeige: '#F5EBDD',
  softPeach: '#F4C9B8',
  darkSlate: '#263B46',
  mutedSlate: '#5E7480',
  white: '#FFFFFF',
};

// Thematic Order Status Visual Configuration
const STATUS_CONFIG = {
  'Pending': {
    label: 'Pending',
    icon: 'time-outline',
    textColor: '#B45309',
    bgColor: '#FEF3C7',
    borderColor: '#FDE68A',
  },
  'In Kitchen': {
    label: 'In Kitchen',
    icon: 'flame-outline',
    textColor: '#1D6377',
    bgColor: '#DCEEF4',
    borderColor: '#B6DDE9',
  },
  'Out for Delivery': {
    label: 'Out for Delivery',
    icon: 'bicycle-outline',
    textColor: '#0F766E',
    bgColor: '#CCFBF1',
    borderColor: '#99F6E4',
  },
  'Delivered': {
    label: 'Delivered',
    icon: 'checkmark-done-circle',
    textColor: '#15803D',
    bgColor: '#DCFCE7',
    borderColor: '#BBF7D0',
  },
  'Cancelled': {
    label: 'Cancelled',
    icon: 'close-circle',
    textColor: '#991B1B',
    bgColor: '#FEE2E2',
    borderColor: '#FECACA',
  },
};

export default function FoodMenuScreen({ navigation, onBack, onOpenRooms }) {
  const [selectedCategory, setSelectedCategory] = useState('All');

  // Live API States
  const [categories, setCategories] = useState(['All', 'Breakfast', 'Lunch', 'Dinner', 'Drinks', 'Desserts']);
  const [specials, setSpecials] = useState([]);
  const [menuItems, setMenuItems] = useState([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [loadError, setLoadError] = useState(null);
  const [partialError, setPartialError] = useState(null);

  // Synchronous concurrency lock to prevent overlapping menu loads
  const isLoadingMenuRef = useRef(false);

  // Mounted-state ref & toast timer ref to prevent memory leaks on unmount
  const isMountedRef = useRef(true);
  const notificationTimerRef = useRef(null);

  const showNotice = useCallback((msg, durationMs = 2600) => {
    setNotificationMessage(msg);
    if (notificationTimerRef.current) {
      clearTimeout(notificationTimerRef.current);
    }
    notificationTimerRef.current = setTimeout(() => {
      if (isMountedRef.current) setNotificationMessage(null);
    }, durationMs);
  }, []);

  // Cart state
  const [cart, setCart] = useState([]);
  const [selectedFoodDetail, setSelectedFoodDetail] = useState(null);
  const [cartVisible, setCartVisible] = useState(false);
  const [orderConfirmedVisible, setOrderConfirmedVisible] = useState(false);
  const [myOrdersVisible, setMyOrdersVisible] = useState(false);
  const [notificationMessage, setNotificationMessage] = useState(null);

  // Authorized delivery rooms fetched dynamically from GET /api/food/my-delivery-rooms
  const [eligibleRooms, setEligibleRooms] = useState([]);
  const [isLoadingRooms, setIsLoadingRooms] = useState(false);
  const [roomsFetchError, setRoomsFetchError] = useState(null);
  const [selectedDeliveryRoomId, setSelectedDeliveryRoomId] = useState(null);
  const [roomError, setRoomError] = useState(null);
  const [specialNote, setSpecialNote] = useState('');

  // Active Order state: stores the confirmed order data object from PostgreSQL
  const [activeOrder, setActiveOrder] = useState(null);

  // Order Placement submission states
  const [isPlacingOrder, setIsPlacingOrder] = useState(false);
  const [checkoutError, setCheckoutError] = useState(null);

  // Safe Public Order Tracking refresh states
  const [isRefreshingTracking, setIsRefreshingTracking] = useState(false);
  const [trackingNotice, setTrackingNotice] = useState(null);

  // Multi-Order History & Batch Tracking states
  const [recentOrders, setRecentOrders] = useState([]);
  const [isRefreshingOrders, setIsRefreshingOrders] = useState(false);
  const [ordersNotice, setOrdersNotice] = useState(null);

  // Shared Application Authentication State (Single Source of Truth)
  const {
    token: authToken,
    user: authUser,
    login: loginGuest,
    logout: logoutGuest,
    handleUnauthorized,
  } = useAuth();
  const [accountOrders, setAccountOrders] = useState([]);
  const [isLoadingAccountOrders, setIsLoadingAccountOrders] = useState(false);
  const [accountOrdersError, setAccountOrdersError] = useState(null);
  const [accountOrdersTotal, setAccountOrdersTotal] = useState(0);
  const [ordersViewTab, setOrdersViewTab] = useState(authToken ? 'account' : 'device'); // 'account' | 'device'
  const [showLoginModal, setShowLoginModal] = useState(false);
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [loginError, setLoginError] = useState(null);

  // Fetch authenticated account orders from backend (GET /api/food/orders/my-orders)
  const fetchAccountOrders = useCallback(async (token) => {
    const activeToken = token || authToken;
    if (!activeToken) {
      setAccountOrders([]);
      setAccountOrdersTotal(0);
      return;
    }
    setIsLoadingAccountOrders(true);
    setAccountOrdersError(null);
    try {
      const res = await getMyOrders(activeToken, { page: 1, limit: 20 });
      if (res && Array.isArray(res.data)) {
        setAccountOrders(res.data);
        setAccountOrdersTotal(res.total || res.data.length);
      } else {
        setAccountOrders([]);
        setAccountOrdersTotal(0);
      }
    } catch (err) {
      console.warn('[FoodMenuScreen] Failed to fetch account orders:', err);
      if (isSessionInvalidationError(err)) {
        const isDeactivated =
          err?.status === 403 &&
          (err?.code === 'ACCOUNT_DEACTIVATED' || err?.data?.code === 'ACCOUNT_DEACTIVATED');
        const msg = isDeactivated
          ? 'Your account has been deactivated. Please contact resort management.'
          : 'Authentication session expired (HTTP 401). Please sign in again.';
        await handleUnauthorized(msg);
        setAccountOrders([]);
        setAccountOrdersTotal(0);
        setAccountOrdersError(msg);
      } else {
        setAccountOrdersError(err.message || 'Unable to retrieve account orders. Please check your connection and retry.');
      }
    } finally {
      setIsLoadingAccountOrders(false);
    }
  }, [authToken, handleUnauthorized]);

  // Load stored local device receipts on mount
  useEffect(() => {
    let isMounted = true;
    async function initReceipts() {
      try {
        const stored = await loadRecentOrders();
        if (isMounted && Array.isArray(stored)) {
          setRecentOrders(stored);
        }
      } catch (err) {
        console.warn('[FoodMenuScreen] Failed to load recent orders on mount:', err);
      }
    }
    initReceipts();
    return () => {
      isMounted = false;
    };
  }, []);

  // Fetch stay-authorized delivery rooms (GET /api/food/my-delivery-rooms)
  const fetchEligibleRooms = useCallback(async (token) => {
    const activeToken = token || authToken;
    if (!activeToken) {
      setEligibleRooms([]);
      setSelectedDeliveryRoomId(null);
      setRoomsFetchError(null);
      return;
    }
    setIsLoadingRooms(true);
    setRoomsFetchError(null);
    try {
      const rooms = await getMyDeliveryRooms(activeToken);
      if (!isMountedRef.current) return;
      setEligibleRooms(rooms);
      if (rooms.length === 1) {
        setSelectedDeliveryRoomId(rooms[0].room_id);
      } else if (rooms.length === 0) {
        setSelectedDeliveryRoomId(null);
      }
    } catch (err) {
      if (!isMountedRef.current) return;
      if (isSessionInvalidationError(err)) {
        await handleUnauthorized('Your session has expired. Please sign in again.');
        setEligibleRooms([]);
        setSelectedDeliveryRoomId(null);
      } else {
        setRoomsFetchError(err?.message || 'Unable to verify eligible rooms right now.');
      }
    } finally {
      if (isMountedRef.current) setIsLoadingRooms(false);
    }
  }, [authToken, handleUnauthorized]);

  // Synchronize account orders & eligible delivery rooms whenever shared auth state changes
  useEffect(() => {
    if (authToken && !isTokenExpired(authToken)) {
      setOrdersViewTab('account');
      fetchAccountOrders(authToken);
      fetchEligibleRooms(authToken);
    } else {
      setAccountOrders([]);
      setAccountOrdersTotal(0);
      setAccountOrdersError(null);
      setEligibleRooms([]);
      setSelectedDeliveryRoomId(null);
      setRoomsFetchError(null);
      setOrdersViewTab('device');
    }
  }, [authToken, fetchAccountOrders, fetchEligibleRooms]);

  // Handle guest login submission via shared AuthContext
  const handleLoginSubmit = async () => {
    const email = (loginEmail || '').trim();
    const password = loginPassword || '';

    if (!email) {
      setLoginError('Please enter your resort account email address.');
      return;
    }
    if (!password) {
      setLoginError('Please enter your account password.');
      return;
    }

    setIsLoggingIn(true);
    setLoginError(null);
    try {
      const { user } = await loginGuest({ email, password });
      setShowLoginModal(false);
      setLoginEmail('');
      setLoginPassword('');
      setOrdersViewTab('account');
      showNotice(`Welcome back, ${user.name || user.email}!`, 4000);
      // Account orders are fetched once automatically via the shared authToken effect
    } catch (err) {
      console.error('[FoodMenuScreen] Login failed:', err);
      setLoginError(err.message || 'Login failed. Please verify your email and password.');
    } finally {
      setIsLoggingIn(false);
    }
  };

  // Handle guest logout via shared AuthContext (PRESERVES local device receipts!)
  const handleLogout = async () => {
    try {
      await logoutGuest();
      setAccountOrders([]);
      setAccountOrdersTotal(0);
      setOrdersViewTab('device');
      showNotice('Signed out. Local device receipts remain saved.', 4000);
    } catch (err) {
      console.warn('[FoodMenuScreen] Logout error:', err);
    }
  };

  // Refresh multiple orders via safe public batch tracking endpoint (max 10 codes)
  const handleRefreshBatchTracking = async () => {
    if (isRefreshingOrders || !recentOrders || recentOrders.length === 0) return;

    const codes = recentOrders
      .map((o) => o.orderCode)
      .filter((c) => typeof c === 'string' && c.trim().length > 0)
      .slice(0, 10);

    if (codes.length === 0) return;

    setIsRefreshingOrders(true);
    setOrdersNotice(null);

    try {
      const trackingList = await getBatchOrderTracking(codes);

      if (Array.isArray(trackingList) && trackingList.length > 0) {
        // Atomically validate and persist status updates to local storage
        const updatedOrders = await updateBatchOrderStatuses(trackingList);
        setRecentOrders(updatedOrders);
        setOrdersNotice('Kitchen status refreshed.');
      } else {
        setOrdersNotice('All orders are up to date.');
      }
    } catch (err) {
      if (err.status === 429) {
        setOrdersNotice('Rate limit reached (max 30/min). Displaying latest known status.');
      } else {
        setOrdersNotice('Unable to reach kitchen tracking. Displaying latest known status.');
      }
    } finally {
      setIsRefreshingOrders(false);
    }
  };

  // Refresh active order progress via safe public tracking endpoint
  const handleRefreshTracking = async () => {
    const code = activeOrder?.orderCode || (activeOrder?.orderId && String(activeOrder.orderId).startsWith('ORD-') ? activeOrder.orderId : null);
    if (!code || isRefreshingTracking) return;

    setIsRefreshingTracking(true);
    setTrackingNotice(null);

    try {
      const tracking = await getOrderTrackingByCode(code);
      if (tracking) {
        setActiveOrder((prev) => {
          if (!prev) return null;
          return {
            ...prev,
            status: tracking.status || prev.status,
            estimatedDelivery: tracking.estimated_delivery_minutes
              ? `~${tracking.estimated_delivery_minutes} minutes`
              : prev.estimatedDelivery,
            estimatedDeliveryMinutes: tracking.estimated_delivery_minutes || prev.estimatedDeliveryMinutes,
          };
        });
        setTrackingNotice('Kitchen status refreshed.');
      }
    } catch (err) {
      if (err.status === 429) {
        setTrackingNotice('Rate limit reached (max 30/min). Please wait a moment.');
      } else if (err.status === 404) {
        setTrackingNotice('Order record not found in active kitchen system.');
      } else {
        setTrackingNotice('Unable to reach kitchen tracking. Check connection.');
      }
    } finally {
      setIsRefreshingTracking(false);
    }
  };

  // Load categories, specials, and menu items from backend with Promise.allSettled
  const loadMenuData = useCallback(async (isRefresh = false) => {
    // Synchronous concurrency guard: reject duplicate calls while a request is in flight
    if (isLoadingMenuRef.current) return;
    isLoadingMenuRef.current = true;

    if (isRefresh) {
      setIsRefreshing(true);
    } else {
      setIsLoading(true);
    }
    setLoadError(null);
    setPartialError(null);

    try {
      const [catResult, specialsResult, itemsResult] = await Promise.allSettled([
        getCategories(),
        getDailySpecials(),
        getFoodItems({ available: 'all' }),
      ]);

      // If component unmounted while requests were in flight, abort state updates
      if (!isMountedRef.current) return;

      let anySuccess = false;
      const errors = [];

      // 1. Process Categories (Ensure 'All' is first, followed by DB categories)
      if (catResult.status === 'fulfilled' && Array.isArray(catResult.value) && catResult.value.length > 0) {
        const names = catResult.value
          .map((c) => (typeof c === 'string' ? c : c.name))
          .filter((n) => Boolean(n) && n.toLowerCase() !== 'all');
        setCategories(['All', ...names]);
        anySuccess = true;
      } else if (catResult.status === 'rejected') {
        errors.push(`Categories: ${catResult.reason?.message || 'Failed to load'}`);
      }

      // 2. Process Daily Specials
      if (specialsResult.status === 'fulfilled') {
        setSpecials(Array.isArray(specialsResult.value) ? specialsResult.value : []);
        anySuccess = true;
      } else {
        errors.push(`Specials: ${specialsResult.reason?.message || 'Failed to load'}`);
      }

      // 3. Process Menu Items
      if (itemsResult.status === 'fulfilled') {
        setMenuItems(Array.isArray(itemsResult.value) ? itemsResult.value : []);
        anySuccess = true;
      } else {
        errors.push(`Menu Dishes: ${itemsResult.reason?.message || 'Failed to load'}`);
      }

      // Handle failure modes
      if (!anySuccess && errors.length > 0) {
        setLoadError(errors.join('\n'));
      } else if (errors.length > 0) {
        setPartialError(errors.join(' • '));
      }
    } catch (err) {
      if (isMountedRef.current) {
        console.error('[FoodMenuScreen] Unexpected error loading menu data:', err);
        setLoadError('An unexpected error occurred while loading menu data. Please retry.');
      }
    } finally {
      if (isMountedRef.current) {
        setIsLoading(false);
        setIsRefreshing(false);
      }
      isLoadingMenuRef.current = false;
    }
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    loadMenuData(false);
    return () => {
      isMountedRef.current = false;
      if (notificationTimerRef.current) {
        clearTimeout(notificationTimerRef.current);
      }
    };
  }, [loadMenuData]);

  // Cart totals in LKR
  const totalCartCount = cart.reduce((acc, curr) => acc + curr.quantity, 0);
  const subtotalLKR = cart.reduce((acc, curr) => acc + curr.item.price * curr.quantity, 0);
  const serviceChargeLKR = Math.round(subtotalLKR * 0.1);
  const grandTotalLKR = subtotalLKR + serviceChargeLKR;

  const filteredSpecials =
    selectedCategory === 'All'
      ? specials
      : specials.filter(
          (item) => item.category && item.category.toLowerCase() === selectedCategory.toLowerCase()
        );

  const filteredMenuItems =
    selectedCategory === 'All'
      ? menuItems
      : menuItems.filter(
          (item) => item.category && item.category.toLowerCase() === selectedCategory.toLowerCase()
        );

  const handleAddToCart = (item) => {
    if (!item.isAvailable) return;
    setCart((prev) => {
      const existing = prev.find((c) => c.item.id === item.id);
      if (existing) {
        return prev.map((c) =>
          c.item.id === item.id ? { ...c, quantity: Math.min(50, c.quantity + 1) } : c
        );
      }
      return [...prev, { item, quantity: 1 }];
    });

    showNotice(`Added "${item.name}"`, 2200);
  };

  const handleUpdateQty = (itemId, delta) => {
    setCart((prev) =>
      prev
        .map((c) => {
          if (c.item.id === itemId) {
            const nextQty = Math.min(50, c.quantity + delta);
            return nextQty > 0 ? { ...c, quantity: nextQty } : null;
          }
          return c;
        })
        .filter(Boolean)
    );
  };

  const handleCheckout = async () => {
    if (isPlacingOrder) return; // Prevent duplicate submissions

    if (!authToken || isTokenExpired(authToken)) {
      if (authToken) {
        await handleUnauthorized('Your authentication session has expired. Please sign in again.');
      }
      setCheckoutError('Please sign in to your guest account to place an in-room dining order.');
      setShowLoginModal(true);
      return;
    }

    const matchedRoom = eligibleRooms.find((rm) => rm.room_id === selectedDeliveryRoomId);
    if (!matchedRoom) {
      setRoomError('Please select one of your stay-authorized delivery rooms before ordering.');
      return;
    }
    setRoomError(null);
    setCheckoutError(null);

    if (!cart || cart.length === 0) {
      setCheckoutError('Your food tray is empty. Add at least one dish before ordering.');
      return;
    }

    if (specialNote && specialNote.trim().length > 500) {
      setCheckoutError('Special kitchen instructions must be 500 characters or fewer.');
      return;
    }

    // Map cart items: strictly send only item_id and quantity (never send client prices or totals)
    const payloadItems = cart.map((line) => ({
      item_id: Number(line.item.item_id || line.item.id),
      quantity: line.quantity,
    }));

    const tokenToSend = authToken;
    setIsPlacingOrder(true);

    try {
      const orderPayload = {
        room_id: matchedRoom.room_id,
        room_number: matchedRoom.room_number,
        room_name: matchedRoom.room_name,
        special_note: specialNote ? specialNote.trim() : undefined,
        items: payloadItems,
      };

      const backendOrder = await createOrder(orderPayload, tokenToSend);

      // Active order for the current session (displayed in confirmation modal)
      const placedActiveOrder = {
        orderId: backendOrder.order_code,
        orderCode: backendOrder.order_code,
        roomName: backendOrder.room_name,
        roomNumber: backendOrder.room_number,
        items: Array.isArray(backendOrder.items)
          ? backendOrder.items.map((it) => ({
              name: it.item_name,
              quantity: it.quantity,
              price: it.unit_price,
              lineTotal: it.line_total,
            }))
          : [],
        subtotalLKR: backendOrder.subtotal,
        serviceChargeLKR: backendOrder.service_charge,
        totalLKR: backendOrder.total_amount,
        specialNote: backendOrder.special_note || '',
        status: backendOrder.status || 'Pending',
        estimatedDelivery: `~${backendOrder.estimated_delivery_minutes || 30} minutes`,
        estimatedDeliveryMinutes: backendOrder.estimated_delivery_minutes || 30,
        createdAt: backendOrder.created_at,
        raw: backendOrder,
      };

      // Minimal receipt for privacy-preserving local storage and recent orders
      const minimalReceipt = {
        orderCode: backendOrder.order_code,
        createdAt: backendOrder.created_at || new Date().toISOString(),
        items: Array.isArray(backendOrder.items)
          ? backendOrder.items.map((it) => ({
              name: it.item_name,
              quantity: it.quantity,
              price: it.unit_price,
            }))
          : [],
        subtotalLKR: backendOrder.subtotal,
        serviceChargeLKR: backendOrder.service_charge,
        totalLKR: backendOrder.total_amount,
        status: backendOrder.status || 'Pending',
        estimatedDeliveryMinutes: backendOrder.estimated_delivery_minutes || 30,
      };

      // 1. Immediately update UI state (Session Success)
      setActiveOrder(placedActiveOrder);
      setRecentOrders((prev) => [
        minimalReceipt,
        ...prev.filter((o) => o.orderCode !== minimalReceipt.orderCode),
      ].slice(0, 10));

      // Clear cart and reset form only after confirmed success
      setCart([]);
      setSpecialNote('');
      setRoomError(null);
      setCheckoutError(null);

      // Close cart tray and open confirmation modal
      setCartVisible(false);
      setOrderConfirmedVisible(true);

      // 2. Decoupled local persistence (isolated try-catch so storage errors NEVER fail the order)
      try {
        await saveOrderReceipt(minimalReceipt);
      } catch (storageError) {
        console.warn('[FoodMenuScreen] Notice: Failed to persist order receipt locally:', storageError.message || storageError);
      }

      // 3. If authenticated, refresh account orders in the background
      if (tokenToSend) {
        fetchAccountOrders(tokenToSend);
      }
    } catch (error) {
      console.error('[FoodMenuScreen] Order creation failed:', error);
      // Strict negative auth handling: 401 or 403 ACCOUNT_DEACTIVATED clears invalid/revoked session without silent anonymous downgrade
      if (isSessionInvalidationError(error)) {
        const isDeactivated =
          error?.status === 403 &&
          (error?.code === 'ACCOUNT_DEACTIVATED' || error?.data?.code === 'ACCOUNT_DEACTIVATED');
        const noticeMsg = isDeactivated
          ? 'Your account has been deactivated. Please contact resort management.'
          : 'Your session has expired or was invalidated. Please sign in again.';
        await handleUnauthorized(noticeMsg);
        setCheckoutError(
          isDeactivated
            ? 'Your account has been deactivated. Please contact resort management.'
            : 'Authentication failed (HTTP 401). Your session expired or was revoked. Please sign in again to place your order.'
        );
      } else {
        const errorMsg =
          error.message ||
          'Unable to place order. Please check your network connection and try again.';
        setCheckoutError(errorMsg);
      }
    } finally {
      setIsPlacingOrder(false);
    }
  };

  const handleNavPress = (screenTarget) => {
    if (screenTarget === 'Home') {
      if (onBack) {
        onBack();
      } else if (navigation && navigation.navigate) {
        navigation.navigate('Home');
      }
    } else if (navigation && navigation.navigate) {
      navigation.navigate(screenTarget);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={THEME.creamWhite} />

      {/* 1. HEADER: Branding, Back Button & Cart */}
      <View style={styles.headerContainer}>
        <View style={styles.brandingRow}>
          <View style={styles.brandingLeft}>
            <TouchableOpacity
              style={styles.headerBackButton}
              activeOpacity={0.7}
              onPress={() => handleNavPress('Home')}
            >
              <Ionicons name="arrow-back" size={18} color={THEME.darkSlate} />
            </TouchableOpacity>

            <View style={styles.brandBadge}>
              <Ionicons name="restaurant" size={11} color={THEME.oceanBlue} />
              <Text style={styles.brandTag}>TENZAL TABLE</Text>
            </View>
          </View>

          <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
            {/* Guest Authentication Button */}
            <TouchableOpacity
              style={[
                styles.authHeaderButton,
                authUser ? styles.authHeaderButtonActive : null,
              ]}
              onPress={() => {
                if (authUser) {
                  setOrdersViewTab('account');
                  setMyOrdersVisible(true);
                } else {
                  setShowLoginModal(true);
                }
              }}
              activeOpacity={0.75}
            >
              <Ionicons
                name={authUser ? 'person-circle' : 'person-outline'}
                size={18}
                color={authUser ? THEME.oceanBlue : THEME.darkSlate}
              />
              {authUser ? (
                <Text style={styles.authHeaderName} numberOfLines={1}>
                  {authUser.name ? authUser.name.split(' ')[0] : 'Guest'}
                </Text>
              ) : null}
            </TouchableOpacity>

            {/* View Orders History */}
            <TouchableOpacity
              style={styles.ordersButton}
              onPress={() => setMyOrdersVisible(true)}
              activeOpacity={0.75}
            >
              <Ionicons name="receipt-outline" size={18} color={THEME.darkSlate} />
            </TouchableOpacity>

            {/* Shopping Cart Button */}
            <TouchableOpacity
              style={styles.cartButton}
              activeOpacity={0.75}
              onPress={() => setCartVisible(true)}
            >
              <Ionicons name="bag-handle-outline" size={20} color={THEME.oceanBlue} />
              {totalCartCount > 0 && (
                <View style={styles.cartBadge}>
                  <Text style={styles.cartBadgeText}>{totalCartCount}</Text>
                </View>
              )}
            </TouchableOpacity>
          </View>
        </View>

        <View style={styles.titleWrapper}>
          <Text style={styles.titlePrimary}>In-Room Dining</Text>
          <Text style={styles.titleSubtitle}>
            Highland Culinary Experiences · Delivered Directly to Your Suite
          </Text>
        </View>

        {/* Temporary Feedback Notification */}
        {notificationMessage && (
          <View style={styles.notificationBanner}>
            <Ionicons name="checkmark-circle" size={15} color={THEME.oceanBlue} />
            <Text style={styles.notificationText} numberOfLines={1}>
              {notificationMessage}
            </Text>
          </View>
        )}
      </View>

      {/* 2. CATEGORY FILTERS */}
      <View style={styles.categorySection}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.categoryScroll}
        >
          {categories.map((cat) => {
            const isSelected = selectedCategory.toLowerCase() === cat.toLowerCase();
            return (
              <TouchableOpacity
                key={cat}
                style={[styles.categoryPill, isSelected && styles.categoryPillActive]}
                onPress={() => setSelectedCategory(cat)}
                activeOpacity={0.8}
              >
                <Text style={[styles.categoryText, isSelected && styles.categoryTextActive]}>
                  {cat}
                </Text>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </View>

      {/* MAIN SCROLLABLE CONTENT WITH LOADING, ERROR & PULL-TO-REFRESH */}
      {isLoading ? (
        <View style={styles.loadingContainer}>
          <ActivityIndicator size="large" color={THEME.oceanBlue} />
          <Text style={styles.loadingText}>Curating artisanal highland menu...</Text>
          <Text style={styles.loadingSubtext}>Connecting to TENZAL Dining Service</Text>
        </View>
      ) : loadError && specials.length === 0 && menuItems.length === 0 ? (
        <View style={styles.errorContainer}>
          <Ionicons name="cloud-offline-outline" size={52} color={THEME.oceanBlue} />
          <Text style={styles.errorTitle}>Unable to Connect to Dining Service</Text>
          <Text style={styles.errorMessage}>{loadError}</Text>
          <TouchableOpacity
            style={styles.retryButton}
            onPress={() => loadMenuData(false)}
            activeOpacity={0.85}
          >
            <Ionicons name="reload" size={16} color={THEME.white} />
            <Text style={styles.retryButtonText}>Retry Connection</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          refreshControl={
            <RefreshControl
              refreshing={isRefreshing}
              onRefresh={() => loadMenuData(true)}
              colors={[THEME.oceanBlue]}
              tintColor={THEME.oceanBlue}
            />
          }
        >
          {/* Partial failure notice if one section failed while others succeeded */}
          {partialError && (
            <View style={styles.partialErrorBanner}>
              <Ionicons name="alert-circle-outline" size={14} color="#92400E" />
              <Text style={styles.partialErrorText} numberOfLines={2}>
                Notice: {partialError}
              </Text>
              <TouchableOpacity onPress={() => loadMenuData(false)} style={styles.partialRetryBtn}>
                <Text style={styles.partialRetryText}>Retry</Text>
              </TouchableOpacity>
            </View>
          )}
        {/* 3. TODAY'S SPECIALS (Horizontal Carousel) */}
        {filteredSpecials.length > 0 && (
          <View style={styles.specialsSection}>
            <View style={styles.sectionHeader}>
              <View>
                <Text style={styles.sectionOverline}>CHEF'S CURATED SELECTION</Text>
                <Text style={styles.sectionTitle}>Today's Specials</Text>
              </View>
              <View style={styles.specialsIndicator}>
                <Ionicons name="flame" size={14} color="#DD6B20" />
                <Text style={styles.specialsIndicatorText}>Daily Fresh</Text>
              </View>
            </View>

            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.specialsScroll}>
              {filteredSpecials.map((dish) => (
                <TouchableOpacity
                  key={dish.id}
                  style={styles.specialCard}
                  activeOpacity={0.9}
                  onPress={() => setSelectedFoodDetail(dish)}
                >
                  <View style={styles.specialImageContainer}>
                    <Image source={{ uri: dish.image }} style={styles.specialImage} resizeMode="cover" />
                    <View style={styles.specialBadge}>
                      <Text style={styles.specialBadgeText}>{dish.badge}</Text>
                    </View>
                  </View>

                  <View style={styles.specialInfo}>
                    <Text style={styles.specialName} numberOfLines={1}>{dish.name}</Text>
                    <Text style={styles.specialDescription} numberOfLines={2}>
                      {dish.description}
                    </Text>

                    <View style={styles.specialFooter}>
                      <View>
                        <Text style={styles.priceLabel}>PRICE</Text>
                        <Text style={styles.specialPrice}>
                          LKR {dish.price.toLocaleString()}
                        </Text>
                      </View>

                      <TouchableOpacity
                        style={styles.specialAddButton}
                        activeOpacity={0.85}
                        onPress={() => handleAddToCart(dish)}
                      >
                        <Ionicons name="add" size={16} color={THEME.white} />
                        <Text style={styles.specialAddButtonText}>Add</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}

        {/* 4. MENU: Two-Column Food Grid */}
        <View style={styles.menuSection}>
          <View style={styles.sectionHeader}>
            <View>
              <Text style={styles.sectionOverline}>
                {selectedCategory === 'All' ? 'ALL DISHES' : `${selectedCategory.toUpperCase()} SELECTION`}
              </Text>
              <Text style={styles.sectionTitle}>
                {selectedCategory === 'All' ? 'Resort Dining Menu' : `${selectedCategory} Menu`}
              </Text>
            </View>
            <Text style={styles.itemCountText}>{filteredMenuItems.length} dishes</Text>
          </View>

          {filteredMenuItems.length === 0 ? (
            <View style={styles.emptyMenuBox}>
              <Ionicons name="restaurant-outline" size={36} color={THEME.mutedSlate} />
              <Text style={styles.emptyMenuTitle}>No dishes found in {selectedCategory}</Text>
              <Text style={styles.emptyMenuSub}>
                Please select another culinary category or pull down to refresh.
              </Text>
            </View>
          ) : (
            <View style={styles.gridContainer}>
              {filteredMenuItems.map((dish) => {
                const isAvailable = dish.isAvailable;
                return (
                  <TouchableOpacity
                    key={dish.id}
                    style={[styles.gridCard, !isAvailable && styles.gridCardSoldOut]}
                    activeOpacity={0.88}
                    onPress={() => setSelectedFoodDetail(dish)}
                  >
                    <View style={styles.gridImageContainer}>
                      <Image
                        source={{ uri: dish.image }}
                        style={[styles.gridImage, !isAvailable && styles.gridImageMuted]}
                        resizeMode="cover"
                      />

                      {/* Sold Out Overlay Badge */}
                      {!isAvailable && (
                        <View style={styles.soldOutOverlay}>
                          <View style={styles.soldOutBadge}>
                            <Ionicons name="close-circle-outline" size={12} color={THEME.white} style={{ marginRight: 3 }} />
                            <Text style={styles.soldOutText}>Sold Out</Text>
                          </View>
                        </View>
                      )}

                      {/* Preparation Time Pill */}
                      {isAvailable && (
                        <View style={styles.prepPill}>
                          <Ionicons name="time-outline" size={10} color={THEME.darkSlate} />
                          <Text style={styles.prepText}>{dish.prepTime}</Text>
                        </View>
                      )}
                    </View>

                    <View style={styles.gridCardBody}>
                      <Text style={styles.gridCardCategory}>{dish.category}</Text>
                      <Text style={styles.gridCardName} numberOfLines={2}>
                        {dish.name}
                      </Text>
                      <Text style={styles.gridCardSubtitle} numberOfLines={1}>
                        {dish.subtitle}
                      </Text>

                      <View style={styles.gridCardFooter}>
                        <View>
                          <Text style={[styles.gridPrice, !isAvailable && styles.gridPriceMuted]}>
                            LKR {dish.price.toLocaleString()}
                          </Text>
                        </View>

                        {isAvailable ? (
                          <TouchableOpacity
                            style={styles.gridAddButton}
                            activeOpacity={0.85}
                            onPress={() => handleAddToCart(dish)}
                          >
                            <Ionicons name="add" size={14} color={THEME.white} />
                            <Text style={styles.gridAddButtonText}>Add</Text>
                          </TouchableOpacity>
                        ) : (
                          <View style={styles.gridDisabledButton}>
                            <Text style={styles.gridDisabledButtonText}>Sold Out</Text>
                          </View>
                        )}
                      </View>
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          )}
        </View>

        <View style={{ height: 28 }} />
      </ScrollView>
      )}

      {/* 5. FOOD DETAILS MODAL */}
      <Modal
        visible={!!selectedFoodDetail}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setSelectedFoodDetail(null)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            {selectedFoodDetail && (
              <>
                <View style={styles.modalTopHeader}>
                  <TouchableOpacity
                    style={styles.modalCloseButton}
                    onPress={() => setSelectedFoodDetail(null)}
                  >
                    <Ionicons name="close" size={20} color={THEME.darkSlate} />
                  </TouchableOpacity>
                  <Text style={styles.modalHeaderTitle}>Dish Details</Text>
                  <View style={{ width: 36 }} />
                </View>

                <ScrollView showsVerticalScrollIndicator={false}>
                  <Image
                    source={{ uri: selectedFoodDetail.image }}
                    style={styles.modalFoodImage}
                    resizeMode="cover"
                  />

                  <View style={styles.modalFoodBody}>
                    <View style={styles.modalCategoryRow}>
                      <View style={styles.dishBadge}>
                        <Text style={styles.dishBadgeText}>{selectedFoodDetail.category}</Text>
                      </View>
                      <View style={styles.prepPill}>
                        <Ionicons name="time-outline" size={11} color={THEME.darkSlate} />
                        <Text style={styles.prepText}>{selectedFoodDetail.prepTime}</Text>
                      </View>
                    </View>

                    <Text style={styles.detailFoodName}>{selectedFoodDetail.name}</Text>
                    <Text style={styles.detailFoodPrice}>
                      LKR {selectedFoodDetail.price.toLocaleString()}
                    </Text>
                    <Text style={styles.detailFoodDesc}>{selectedFoodDetail.description || selectedFoodDetail.subtitle}</Text>

                    {/* Ingredients List */}
                    {selectedFoodDetail.ingredients && (
                      <View style={styles.ingredientsBox}>
                        <Text style={styles.boxTitle}>Fresh Ingredients & Seasoning</Text>
                        {selectedFoodDetail.ingredients.map((ing, i) => (
                          <View key={i} style={styles.ingRow}>
                            <Ionicons name="leaf-outline" size={13} color={THEME.oceanBlue} />
                            <Text style={styles.ingText}>{ing}</Text>
                          </View>
                        ))}
                      </View>
                    )}

                    {/* Add to Cart CTA */}
                    {selectedFoodDetail.isAvailable ? (
                      <TouchableOpacity
                        style={styles.detailAddBtn}
                        activeOpacity={0.85}
                        onPress={() => {
                          handleAddToCart(selectedFoodDetail);
                          setSelectedFoodDetail(null);
                        }}
                      >
                        <Ionicons name="bag-add" size={18} color={THEME.white} />
                        <Text style={styles.detailAddBtnText}>
                          Add to Order · LKR {selectedFoodDetail.price.toLocaleString()}
                        </Text>
                      </TouchableOpacity>
                    ) : (
                      <View style={styles.detailSoldOutBtn}>
                        <Text style={styles.detailSoldOutBtnText}>Currently Unavailable</Text>
                      </View>
                    )}
                  </View>
                </ScrollView>
              </>
            )}
          </View>
        </View>
      </Modal>

      {/* 6. SHOPPING CART MODAL */}
      <Modal
        visible={cartVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setCartVisible(false)}
      >
        <KeyboardAvoidingView
          style={styles.modalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.modalSheet}>
            <View style={styles.modalTopHeader}>
              <TouchableOpacity
                style={styles.modalCloseButton}
                onPress={() => setCartVisible(false)}
              >
                <Ionicons name="close" size={20} color={THEME.darkSlate} />
              </TouchableOpacity>
              <Text style={styles.modalHeaderTitle}>Your Order Tray</Text>
              <TouchableOpacity onPress={() => setCart([])}>
                <Text style={styles.clearCartText}>Clear</Text>
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: 18 }}>
              {cart.length === 0 ? (
                <View style={styles.emptyCartBox}>
                  <Ionicons name="restaurant-outline" size={48} color={THEME.sandBeige} />
                  <Text style={styles.emptyCartTitle}>Your food tray is empty</Text>
                  <Text style={styles.emptyCartSub}>Select items from the menu to build your in-room order.</Text>
                </View>
              ) : (
                <>
                  {/* Cart Items List */}
                  {cart.map((line) => (
                    <View key={line.item.id} style={styles.cartItemRow}>
                      <Image source={{ uri: line.item.image }} style={styles.cartThumb} resizeMode="cover" />
                      <View style={{ flex: 1, marginLeft: 10 }}>
                        <Text style={styles.cartItemName} numberOfLines={1}>{line.item.name}</Text>
                        <Text style={styles.cartItemUnitPrice}>LKR {line.item.price.toLocaleString()}</Text>
                      </View>

                      {/* Quantity Controls */}
                      <View style={styles.qtyControl}>
                        <TouchableOpacity
                          style={styles.qtyBtn}
                          onPress={() => handleUpdateQty(line.item.id, -1)}
                        >
                          <Ionicons name="remove" size={14} color={THEME.darkSlate} />
                        </TouchableOpacity>
                        <Text style={styles.qtyNum}>{line.quantity}</Text>
                        <TouchableOpacity
                          style={styles.qtyBtn}
                          onPress={() => handleUpdateQty(line.item.id, 1)}
                        >
                          <Ionicons name="add" size={14} color={THEME.darkSlate} />
                        </TouchableOpacity>
                      </View>
                    </View>
                  ))}

                  {/* Authenticated Guest Identity & Stay-Verified Room Delivery */}
                  {authUser ? (
                    <View style={styles.identityCardAuthenticated}>
                      <View style={styles.identityLeft}>
                        <Ionicons name="shield-checkmark" size={18} color="#0D9488" />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.identityTitle}>
                            Ordering as <Text style={{ fontWeight: '700' }}>{authUser.name}</Text>
                          </Text>
                          <Text style={styles.identitySubtitle} numberOfLines={1}>
                            {authUser.email} · Stay-verified billing
                          </Text>
                        </View>
                      </View>
                      <TouchableOpacity
                        style={styles.identitySwitchBtn}
                        onPress={handleLogout}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.identitySwitchText}>Sign Out</Text>
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <View style={styles.identityCardAnonymous}>
                      <View style={styles.identityLeft}>
                        <Ionicons name="lock-closed-outline" size={18} color={THEME.oceanBlue} />
                        <View style={{ flex: 1 }}>
                          <Text style={styles.identityTitle}>Guest Sign-In Required</Text>
                          <Text style={styles.identitySubtitle}>
                            Sign in to verify your active room booking before placing an in-room dining order.
                          </Text>
                        </View>
                      </View>
                      <TouchableOpacity
                        style={styles.identitySignInBtn}
                        onPress={() => setShowLoginModal(true)}
                        activeOpacity={0.7}
                      >
                        <Text style={styles.identitySignInText}>Sign In</Text>
                      </TouchableOpacity>
                    </View>
                  )}

                  {/* Dynamic Stay-Authorized Delivery Room Selection */}
                  {authUser && (
                    <View style={styles.deliveryBox}>
                      <View style={styles.deliveryHeaderRow}>
                        <Text style={styles.boxTitle}>Select Authorized Delivery Room</Text>
                        {selectedDeliveryRoomId ? (
                          <View style={styles.selectedPill}>
                            <Text style={styles.selectedPillText}>Verified</Text>
                          </View>
                        ) : (
                          <View style={styles.requiredPill}>
                            <Text style={styles.requiredPillText}>Required</Text>
                          </View>
                        )}
                      </View>

                      {isLoadingRooms ? (
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 10 }}>
                          <ActivityIndicator size="small" color={THEME.oceanBlue} />
                          <Text style={styles.deliveryHelperText}>Checking your active stays...</Text>
                        </View>
                      ) : roomsFetchError ? (
                        <View style={styles.roomErrorBanner}>
                          <Ionicons name="alert-circle" size={15} color="#E53E3E" />
                          <Text style={styles.roomErrorText}>{roomsFetchError}</Text>
                          <TouchableOpacity onPress={() => fetchEligibleRooms(authToken)}>
                            <Text style={{ fontSize: 11, fontWeight: '700', color: THEME.oceanBlue }}>Retry</Text>
                          </TouchableOpacity>
                        </View>
                      ) : eligibleRooms.length === 0 ? (
                        <View style={styles.roomErrorBanner}>
                          <Ionicons name="bed-outline" size={16} color="#9B2C2C" />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.roomErrorText}>
                              No active stay found for room delivery. Please confirm or check in to a room booking first.
                            </Text>
                            {onOpenRooms && (
                              <TouchableOpacity
                                style={{ marginTop: 6 }}
                                onPress={() => {
                                  setCartVisible(false);
                                  onOpenRooms();
                                }}
                              >
                                <Text style={{ fontSize: 11, fontWeight: '700', color: THEME.oceanBlue }}>
                                  Browse Rooms & Suites →
                                </Text>
                              </TouchableOpacity>
                            )}
                          </View>
                        </View>
                      ) : (
                        <>
                          <Text style={styles.deliveryHelperText}>
                            Choose the room linked to your active TENZAL reservation:
                          </Text>
                          <View style={styles.roomSelectWrap}>
                            {eligibleRooms.map((rm) => {
                              const isChosen = selectedDeliveryRoomId === rm.room_id;
                              return (
                                <TouchableOpacity
                                  key={String(rm.room_id)}
                                  style={[styles.roomSelectPill, isChosen && styles.roomSelectPillActive]}
                                  onPress={() => {
                                    setSelectedDeliveryRoomId(rm.room_id);
                                    setRoomError(null);
                                  }}
                                  activeOpacity={0.8}
                                >
                                  <Ionicons
                                    name={isChosen ? 'radio-button-on' : 'radio-button-off'}
                                    size={16}
                                    color={isChosen ? THEME.oceanBlue : THEME.mutedSlate}
                                  />
                                  <View style={{ flex: 1 }}>
                                    <Text style={[styles.roomSelectName, isChosen && styles.roomSelectNameActive]}>
                                      Room {rm.room_number} — {rm.room_name}
                                    </Text>
                                    {rm.booking_reference ? (
                                      <Text style={{ fontSize: 10, color: THEME.mutedSlate, marginTop: 2 }}>
                                        Stay {rm.booking_reference} ({rm.booking_status})
                                      </Text>
                                    ) : null}
                                  </View>
                                </TouchableOpacity>
                              );
                            })}
                          </View>
                        </>
                      )}

                      {roomError && (
                        <View style={styles.roomErrorBanner}>
                          <Ionicons name="alert-circle" size={15} color="#E53E3E" />
                          <Text style={styles.roomErrorText}>{roomError}</Text>
                        </View>
                      )}

                      <TextInput
                        placeholder="Special kitchen instructions or dietary notes (max 500 chars)..."
                        placeholderTextColor={THEME.mutedSlate}
                        value={specialNote}
                        onChangeText={setSpecialNote}
                        maxLength={500}
                        style={styles.notesInput}
                      />

                      {checkoutError && (
                        <View style={styles.checkoutErrorBanner}>
                          <Ionicons name="alert-circle" size={16} color="#DC2626" />
                          <Text style={styles.checkoutErrorText}>{checkoutError}</Text>
                        </View>
                      )}
                    </View>
                  )}

                  {/* Bill Summary */}
                  <View style={styles.billBox}>
                    <View style={styles.billRow}>
                      <Text style={styles.billLabel}>Subtotal</Text>
                      <Text style={styles.billVal}>LKR {subtotalLKR.toLocaleString()}</Text>
                    </View>
                    <View style={styles.billRow}>
                      <Text style={styles.billLabel}>Resort Service Charge (10%)</Text>
                      <Text style={styles.billVal}>LKR {serviceChargeLKR.toLocaleString()}</Text>
                    </View>
                    <View style={[styles.billRow, styles.totalRow]}>
                      <Text style={styles.totalLabel}>Total Charge to Room</Text>
                      <Text style={styles.totalVal}>LKR {grandTotalLKR.toLocaleString()}</Text>
                    </View>
                    <Text style={styles.demoBillNotice}>
                      * All prices in LKR. Authoritative totals are verified by the kitchen upon order confirmation.
                    </Text>
                  </View>

                  {/* Checkout Button */}
                  <TouchableOpacity
                    style={[
                      styles.checkoutBtn,
                      (!authUser || !selectedDeliveryRoomId || isPlacingOrder) && styles.checkoutBtnPending,
                    ]}
                    activeOpacity={isPlacingOrder ? 1 : 0.85}
                    disabled={isPlacingOrder || (Boolean(authUser) && !selectedDeliveryRoomId)}
                    onPress={authUser ? handleCheckout : () => setShowLoginModal(true)}
                  >
                    {isPlacingOrder ? (
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <ActivityIndicator size="small" color={THEME.white} />
                        <Text style={styles.checkoutBtnText}>Placing In-Room Order...</Text>
                      </View>
                    ) : !authUser ? (
                      <>
                        <Ionicons name="log-in-outline" size={18} color={THEME.white} />
                        <Text style={styles.checkoutBtnText}>Sign In to Place Order</Text>
                      </>
                    ) : (
                      <>
                        <Ionicons
                          name={selectedDeliveryRoomId ? 'checkmark-circle' : 'alert-circle-outline'}
                          size={18}
                          color={THEME.white}
                        />
                        <Text style={styles.checkoutBtnText}>
                          {selectedDeliveryRoomId
                            ? `Place Order · LKR ${grandTotalLKR.toLocaleString()}`
                            : 'Active Room Required to Order'}
                        </Text>
                      </>
                    )}
                  </TouchableOpacity>
                </>
              )}
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* 7. ORDER CONFIRMATION MODAL */}
      <Modal
        visible={orderConfirmedVisible}
        animationType="fade"
        transparent={true}
        onRequestClose={() => setOrderConfirmedVisible(false)}
      >
        <View style={[styles.modalOverlay, { justifyContent: 'center', padding: 20 }]}>
          <View style={styles.confirmationCard}>
            <View style={styles.confirmedIconCircle}>
              <Ionicons name="checkmark-done" size={36} color={THEME.white} />
            </View>

            <Text style={styles.confirmHeading}>Order Confirmed!</Text>
            <Text style={styles.orderNumber}>ORDER #{activeOrder?.orderCode || activeOrder?.orderId || 'PENDING'}</Text>
            
            <View style={styles.confirmRoomBox}>
              <Text style={styles.confirmRoomLabel}>DELIVERING TO</Text>
              <Text style={styles.confirmRoomVal}>
                {activeOrder?.roomName || 'Room not assigned'}
              </Text>
            </View>

            <View style={styles.etaBox}>
              <Ionicons name="time-outline" size={18} color={THEME.oceanBlue} />
              <Text style={styles.etaText}>
                Estimated Delivery: {activeOrder?.estimatedDelivery || '~30 minutes'}
              </Text>
            </View>

            <Text style={styles.confirmDemoDisclaimer}>
              Your order has been recorded in the resort kitchen system. Status: {activeOrder?.status || 'Pending'}.
            </Text>

            <TouchableOpacity
              style={styles.doneBtn}
              onPress={() => setOrderConfirmedVisible(false)}
            >
              <Text style={styles.doneBtnText}>Back to Food Menu</Text>
            </TouchableOpacity>
          </View>
        </View>
      </Modal>

      {/* 8. MY ORDERS MODAL */}
      <Modal
        visible={myOrdersVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setMyOrdersVisible(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalSheet}>
            {/* Modal Header */}
            <View style={styles.modalTopHeader}>
              <TouchableOpacity
                style={styles.modalCloseButton}
                onPress={() => setMyOrdersVisible(false)}
              >
                <Ionicons name="close" size={20} color={THEME.darkSlate} />
              </TouchableOpacity>
              <Text style={styles.modalHeaderTitle}>My In-Room Orders</Text>
              <TouchableOpacity
                style={[
                  styles.modalRefreshButton,
                  ((ordersViewTab === 'account' && isLoadingAccountOrders) ||
                    (ordersViewTab === 'device' && (isRefreshingOrders || isRefreshingTracking))) && {
                    opacity: 0.6,
                  },
                ]}
                onPress={() => {
                  if (ordersViewTab === 'account') {
                    if (authToken) fetchAccountOrders(authToken);
                  } else {
                    handleRefreshBatchTracking();
                  }
                }}
                disabled={
                  ordersViewTab === 'account'
                    ? isLoadingAccountOrders || !authToken
                    : isRefreshingOrders || (!recentOrders.length && !activeOrder)
                }
                activeOpacity={0.7}
              >
                <Ionicons
                  name={
                    (ordersViewTab === 'account' && isLoadingAccountOrders) ||
                    (ordersViewTab === 'device' && isRefreshingOrders)
                      ? 'sync'
                      : 'refresh'
                  }
                  size={16}
                  color={THEME.oceanBlue}
                />
              </TouchableOpacity>
            </View>

            {/* View Selection Tabs: Account Orders (Cloud) vs Device Receipts (Local) */}
            <View style={styles.ordersTabRow}>
              <TouchableOpacity
                style={[styles.ordersTabItem, ordersViewTab === 'account' && styles.ordersTabItemActive]}
                onPress={() => setOrdersViewTab('account')}
                activeOpacity={0.75}
              >
                <Ionicons
                  name="cloud-outline"
                  size={14}
                  color={ordersViewTab === 'account' ? THEME.oceanBlue : THEME.mutedSlate}
                />
                <Text style={[styles.ordersTabText, ordersViewTab === 'account' && styles.ordersTabTextActive]}>
                  Account Orders
                </Text>
                {authToken && accountOrders.length > 0 && (
                  <View style={[styles.ordersTabBadge, ordersViewTab === 'account' && styles.ordersTabBadgeActive]}>
                    <Text style={[styles.ordersTabBadgeText, ordersViewTab === 'account' && styles.ordersTabBadgeTextActive]}>
                      {accountOrders.length}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={[styles.ordersTabItem, ordersViewTab === 'device' && styles.ordersTabItemActive]}
                onPress={() => setOrdersViewTab('device')}
                activeOpacity={0.75}
              >
                <Ionicons
                  name="phone-portrait-outline"
                  size={14}
                  color={ordersViewTab === 'device' ? THEME.oceanBlue : THEME.mutedSlate}
                />
                <Text style={[styles.ordersTabText, ordersViewTab === 'device' && styles.ordersTabTextActive]}>
                  Device Receipts
                </Text>
                {recentOrders.length > 0 && (
                  <View style={[styles.ordersTabBadge, ordersViewTab === 'device' && styles.ordersTabBadgeActive]}>
                    <Text style={[styles.ordersTabBadgeText, ordersViewTab === 'device' && styles.ordersTabBadgeTextActive]}>
                      {recentOrders.length}
                    </Text>
                  </View>
                )}
              </TouchableOpacity>
            </View>

            {/* Guest Authentication Status Banner */}
            {authUser ? (
              <View style={styles.ordersAuthStatusBar}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                  <Ionicons name="shield-checkmark" size={14} color="#0D9488" />
                  <Text style={styles.ordersAuthStatusText} numberOfLines={1}>
                    Signed in as <Text style={{ fontWeight: '700' }}>{authUser.name}</Text>
                  </Text>
                </View>
                <TouchableOpacity onPress={handleLogout} style={styles.ordersAuthStatusBtn}>
                  <Text style={styles.ordersAuthStatusBtnText}>Sign Out</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View style={styles.ordersGuestNoticeBar}>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flex: 1 }}>
                  <Ionicons name="sparkles" size={13} color={THEME.oceanBlue} />
                  <Text style={styles.ordersGuestNoticeText} numberOfLines={1}>
                    Sign in to sync your resort orders across devices
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => setShowLoginModal(true)}
                  style={styles.ordersGuestSignInBtn}
                >
                  <Text style={styles.ordersGuestSignInBtnText}>Sign In</Text>
                </TouchableOpacity>
              </View>
            )}

            {/* TAB 1: AUTHENTICATED ACCOUNT ORDERS (Cloud API) */}
            {ordersViewTab === 'account' ? (
              !authToken ? (
                /* Unauthenticated state prompt */
                <ScrollView contentContainerStyle={{ padding: 20, alignItems: 'center', justifyContent: 'center' }}>
                  <View style={styles.accountPromptCard}>
                    <View style={styles.accountPromptIconWrap}>
                      <Ionicons name="person-circle-outline" size={44} color={THEME.oceanBlue} />
                    </View>
                    <Text style={styles.accountPromptTitle}>Sign in to View Orders</Text>
                    <Text style={styles.accountPromptSub}>
                      Access your personal dining history, active room charges, and real-time kitchen tracking associated with your resort reservation.
                    </Text>
                    <TouchableOpacity
                      style={styles.accountPromptBtn}
                      onPress={() => setShowLoginModal(true)}
                      activeOpacity={0.85}
                    >
                      <Ionicons name="log-in-outline" size={16} color={THEME.white} />
                      <Text style={styles.accountPromptBtnText}>Sign In to Guest Account</Text>
                    </TouchableOpacity>
                  </View>
                </ScrollView>
              ) : (
                /* Authenticated state */
                <ScrollView
                  contentContainerStyle={{ padding: 18, paddingBottom: 40 }}
                  refreshControl={
                    <RefreshControl
                      refreshing={isLoadingAccountOrders}
                      onRefresh={() => fetchAccountOrders(authToken)}
                      colors={[THEME.oceanBlue]}
                      tintColor={THEME.oceanBlue}
                    />
                  }
                >
                  {isLoadingAccountOrders && (!accountOrders || accountOrders.length === 0) ? (
                    <View style={styles.accountLoadingBox}>
                      <ActivityIndicator size="small" color={THEME.oceanBlue} />
                      <Text style={styles.accountLoadingText}>Retrieving your dining history...</Text>
                    </View>
                  ) : accountOrdersError ? (
                    <View style={styles.accountErrorBox}>
                      <Ionicons name="alert-circle-outline" size={32} color="#DC2626" />
                      <Text style={styles.accountErrorTitle}>Unable to Load Orders</Text>
                      <Text style={styles.accountErrorMsg}>{accountOrdersError}</Text>
                      <TouchableOpacity
                        style={styles.accountRetryBtn}
                        onPress={() => fetchAccountOrders(authToken)}
                        activeOpacity={0.8}
                      >
                        <Ionicons name="refresh" size={14} color={THEME.white} />
                        <Text style={styles.accountRetryBtnText}>Retry</Text>
                      </TouchableOpacity>
                    </View>
                  ) : accountOrders && accountOrders.length > 0 ? (
                    accountOrders.map((order, idx) => {
                      const statusCfg = STATUS_CONFIG[order.status] || STATUS_CONFIG['Pending'];
                      const formattedDate = order.created_at
                        ? new Date(order.created_at).toLocaleDateString(undefined, {
                            month: 'short',
                            day: 'numeric',
                            hour: '2-digit',
                            minute: '2-digit',
                          })
                        : 'Recent Order';

                      return (
                        <View key={order.order_code || order.id || idx} style={styles.orderHistoryCard}>
                          {/* Card Header: Order Code & Status Badge */}
                          <View style={styles.orderCardHeader}>
                            <View style={styles.orderCodeBadge}>
                              <Ionicons name="receipt-outline" size={13} color={THEME.darkSlate} />
                              <Text style={styles.orderCodeText}>{order.order_code}</Text>
                            </View>
                            <View
                              style={[
                                styles.statusBadge,
                                { backgroundColor: statusCfg.bgColor, borderColor: statusCfg.borderColor },
                              ]}
                            >
                              <Ionicons name={statusCfg.icon} size={11} color={statusCfg.textColor} />
                              <Text style={[styles.statusBadgeText, { color: statusCfg.textColor }]}>
                                {statusCfg.label}
                              </Text>
                            </View>
                          </View>

                          {/* Date & Room Destination */}
                          <View style={styles.orderMetaRow}>
                            <Text style={styles.orderMetaDate}>{formattedDate}</Text>
                            <View style={styles.roomBadgeSmall}>
                              <Ionicons name="bed-outline" size={10} color={THEME.mutedSlate} />
                              <Text style={styles.roomBadgeSmallText}>
                                {order.room_name || `Room ${order.room_number}`}
                              </Text>
                            </View>
                          </View>

                          {/* Dishes Itemized Summary */}
                          <View style={styles.orderItemsBox}>
                            {Array.isArray(order.items) && order.items.length > 0 ? (
                              order.items.map((it, itemIdx) => (
                                <View key={itemIdx} style={styles.orderItemLine}>
                                  <Text style={styles.orderItemName} numberOfLines={1}>
                                    {it.item_name || it.name}
                                  </Text>
                                  <Text style={styles.orderItemQtyPrice}>
                                    x{it.quantity} · LKR {((it.unit_price || it.price) * it.quantity).toLocaleString()}
                                  </Text>
                                </View>
                              ))
                            ) : (
                              <Text style={styles.orderItemEmpty}>In-room dining dish details recorded</Text>
                            )}
                          </View>

                          {/* Special kitchen note if present */}
                          {order.special_note ? (
                            <View style={styles.orderNoteBanner}>
                              <Ionicons name="chatbubble-ellipses-outline" size={11} color={THEME.mutedSlate} />
                              <Text style={styles.orderNoteBannerText} numberOfLines={2}>
                                {order.special_note}
                              </Text>
                            </View>
                          ) : null}

                          {/* Financial Total */}
                          <View style={styles.orderCardFooter}>
                            <Text style={styles.orderTotalLabel}>Total Amount</Text>
                            <Text style={styles.orderTotalValue}>
                              LKR {order.total_amount ? Number(order.total_amount).toLocaleString() : '0'}
                            </Text>
                          </View>
                        </View>
                      );
                    })
                  ) : (
                    /* Empty order history state */
                    <View style={styles.emptyOrdersBox}>
                      <Ionicons name="receipt-outline" size={48} color={THEME.sandBeige} />
                      <Text style={styles.emptyOrdersTitle}>No Account Orders Yet</Text>
                      <Text style={styles.emptyOrdersSub}>
                        You haven't placed any in-room dining orders with this account yet. Dishes ordered while signed in will appear here.
                      </Text>
                    </View>
                  )}
                </ScrollView>
              )
            ) : (
              /* TAB 2: LOCAL DEVICE RECEIPTS (Privacy-preserving stored orders) */
              <ScrollView
                contentContainerStyle={{ padding: 18, paddingBottom: 40 }}
                refreshControl={
                  <RefreshControl
                    refreshing={isRefreshingOrders}
                    onRefresh={handleRefreshBatchTracking}
                    colors={[THEME.oceanBlue]}
                    tintColor={THEME.oceanBlue}
                  />
                }
              >
                {ordersNotice ? (
                  <View style={styles.ordersNoticeBanner}>
                    <Ionicons name="information-circle-outline" size={13} color={THEME.oceanBlue} />
                    <Text style={styles.ordersNoticeText}>{ordersNotice}</Text>
                  </View>
                ) : null}

                {recentOrders && recentOrders.length > 0 ? (
                  recentOrders.map((order, idx) => {
                    const statusCfg = STATUS_CONFIG[order.status] || STATUS_CONFIG['Pending'];
                    const formattedDate = order.createdAt
                      ? new Date(order.createdAt).toLocaleDateString(undefined, {
                          month: 'short',
                          day: 'numeric',
                          hour: '2-digit',
                          minute: '2-digit',
                        })
                      : 'Recent Order';

                    return (
                      <View key={order.orderCode || idx} style={styles.orderHistoryCard}>
                        {/* Card Header: Order Code & Status Badge */}
                        <View style={styles.orderCardHeader}>
                          <View style={styles.orderCodeBadge}>
                            <Ionicons name="receipt-outline" size={13} color={THEME.darkSlate} />
                            <Text style={styles.orderCodeText}>{order.orderCode}</Text>
                          </View>
                          <View
                            style={[
                              styles.statusBadge,
                              { backgroundColor: statusCfg.bgColor, borderColor: statusCfg.borderColor },
                            ]}
                          >
                            <Ionicons name={statusCfg.icon} size={11} color={statusCfg.textColor} />
                            <Text style={[styles.statusBadgeText, { color: statusCfg.textColor }]}>
                              {statusCfg.label}
                            </Text>
                          </View>
                        </View>

                        {/* Date & Delivery Progress ETA */}
                        <View style={styles.orderMetaRow}>
                          <Text style={styles.orderMetaDate}>{formattedDate}</Text>
                          {order.status !== 'Delivered' && order.status !== 'Cancelled' ? (
                            <View style={styles.etaPill}>
                              <Ionicons name="time-outline" size={10} color={THEME.oceanBlue} />
                              <Text style={styles.etaPillText}>
                                ETA: ~{order.estimatedDeliveryMinutes || 30} min
                              </Text>
                            </View>
                          ) : null}
                        </View>

                        {/* Dishes Itemized Summary */}
                        <View style={styles.orderItemsBox}>
                          {Array.isArray(order.items) && order.items.length > 0 ? (
                            order.items.map((it, itemIdx) => (
                              <View key={itemIdx} style={styles.orderItemLine}>
                                <Text style={styles.orderItemName} numberOfLines={1}>
                                  {it.name}
                                </Text>
                                <Text style={styles.orderItemQtyPrice}>
                                  x{it.quantity} · LKR {(it.price * it.quantity).toLocaleString()}
                                </Text>
                              </View>
                            ))
                          ) : (
                            <Text style={styles.orderItemEmpty}>In-room dining dish details recorded</Text>
                          )}
                        </View>

                        {/* Financial Total */}
                        <View style={styles.orderCardFooter}>
                          <Text style={styles.orderTotalLabel}>Total Amount</Text>
                          <Text style={styles.orderTotalValue}>
                            LKR {order.totalLKR ? Number(order.totalLKR).toLocaleString() : '0'}
                          </Text>
                        </View>
                      </View>
                    );
                  })
                ) : activeOrder ? (
                  /* Fallback to single activeOrder if recentOrders not yet hydrated */
                  <View style={styles.activeOrderCard}>
                    <View style={styles.orderHeaderRow}>
                      <Text style={styles.orderCode}>{activeOrder.orderCode || activeOrder.orderId}</Text>
                      <View style={styles.statusPill}>
                        <Text style={styles.statusPillText}>{activeOrder.status || 'Pending'}</Text>
                      </View>
                    </View>

                    <View style={styles.trackingBarRow}>
                      <TouchableOpacity
                        style={[styles.trackingRefreshBtn, isRefreshingTracking && { opacity: 0.6 }]}
                        onPress={handleRefreshTracking}
                        disabled={isRefreshingTracking}
                        activeOpacity={0.7}
                      >
                        <Ionicons
                          name={isRefreshingTracking ? 'sync' : 'refresh'}
                          size={12}
                          color={THEME.oceanBlue}
                        />
                        <Text style={styles.trackingRefreshText}>
                          {isRefreshingTracking ? 'Checking...' : 'Live Kitchen Status'}
                        </Text>
                      </TouchableOpacity>
                      {trackingNotice ? (
                        <Text style={styles.trackingNoticeText}>{trackingNotice}</Text>
                      ) : null}
                    </View>

                    <Text style={styles.orderItemsPreview}>
                      {activeOrder.items && activeOrder.items.length > 0
                        ? activeOrder.items
                            .map(
                              (it) =>
                                `• ${it.name} x${it.quantity} (LKR ${(
                                  it.lineTotal || it.price * it.quantity
                                ).toLocaleString()})`
                            )
                            .join('\n')
                        : '• No items in active order'}
                    </Text>

                    <View style={styles.orderFinancialSummary}>
                      <View style={styles.orderFinanceRow}>
                        <Text style={styles.orderFinanceLabel}>Total Amount</Text>
                        <Text style={[styles.orderFinanceVal, { fontWeight: '800', color: THEME.oceanBlue }]}>
                          LKR {activeOrder.totalLKR ? activeOrder.totalLKR.toLocaleString() : '0'}
                        </Text>
                      </View>
                    </View>
                  </View>
                ) : (
                  <View style={styles.emptyOrdersBox}>
                    <Ionicons name="receipt-outline" size={48} color={THEME.sandBeige} />
                    <Text style={styles.emptyOrdersTitle}>No in-room dining orders yet</Text>
                    <Text style={styles.emptyOrdersSub}>
                      Select culinary dishes from the menu to build your in-room dining order. Real-time kitchen progress and recent receipts will appear here.
                    </Text>
                  </View>
                )}

                <View style={styles.deviceReceiptsFootnote}>
                  <Ionicons name="shield-outline" size={12} color={THEME.mutedSlate} />
                  <Text style={styles.deviceReceiptsFootnoteText}>
                    Device receipts are stored locally on this device and remain available even after logging out.
                  </Text>
                </View>
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      {/* 9. GUEST SIGN IN MODAL */}
      <Modal
        visible={showLoginModal}
        animationType="fade"
        transparent={true}
        onRequestClose={() => {
          if (!isLoggingIn) setShowLoginModal(false);
        }}
      >
        <KeyboardAvoidingView
          style={styles.loginModalOverlay}
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        >
          <View style={styles.loginModalCard}>
            <View style={styles.loginModalHeader}>
              <View style={styles.loginBrandBadge}>
                <Ionicons name="sparkles" size={12} color={THEME.oceanBlue} />
                <Text style={styles.loginBrandTag}>TENZAL GUEST ACCESS</Text>
              </View>
              <TouchableOpacity
                onPress={() => {
                  if (!isLoggingIn) setShowLoginModal(false);
                }}
                disabled={isLoggingIn}
                style={styles.loginCloseBtn}
              >
                <Ionicons name="close" size={18} color={THEME.darkSlate} />
              </TouchableOpacity>
            </View>

            <Text style={styles.loginModalTitle}>Guest Sign In</Text>
            <Text style={styles.loginModalSub}>
              Sign in to associate in-room dining orders with your resort reservation and access full dining history.
            </Text>

            {loginError && (
              <View style={styles.loginErrorBanner}>
                <Ionicons name="alert-circle" size={15} color="#DC2626" />
                <Text style={styles.loginErrorText}>{loginError}</Text>
              </View>
            )}

            <View style={styles.loginInputWrap}>
              <Text style={styles.loginInputLabel}>Email Address</Text>
              <TextInput
                style={styles.loginInput}
                placeholder="you@example.com"
                placeholderTextColor={THEME.mutedSlate}
                value={loginEmail}
                onChangeText={setLoginEmail}
                autoCapitalize="none"
                keyboardType="email-address"
                editable={!isLoggingIn}
              />
            </View>

            <View style={styles.loginInputWrap}>
              <Text style={styles.loginInputLabel}>Password</Text>
              <TextInput
                style={styles.loginInput}
                placeholder="••••••••"
                placeholderTextColor={THEME.mutedSlate}
                value={loginPassword}
                onChangeText={setLoginPassword}
                secureTextEntry
                editable={!isLoggingIn}
              />
            </View>

            <TouchableOpacity
              style={[styles.loginSubmitBtn, isLoggingIn && { opacity: 0.7 }]}
              onPress={handleLoginSubmit}
              disabled={isLoggingIn}
              activeOpacity={0.85}
            >
              {isLoggingIn ? (
                <ActivityIndicator size="small" color={THEME.white} />
              ) : (
                <Text style={styles.loginSubmitBtnText}>Sign In</Text>
              )}
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.loginCancelBtn}
              onPress={() => setShowLoginModal(false)}
              disabled={isLoggingIn}
            >
              <Text style={styles.loginCancelBtnText}>Browse Menu Only</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      {/* Unified Bottom Navigation */}
      <BottomNavigation activeTab="Home" onTabPress={handleNavPress} />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: THEME.creamWhite,
    ...(Platform.OS === 'web' && {
      height: '100vh',
      maxWidth: 480,
      alignSelf: 'center',
      width: '100%',
      shadowColor: '#000',
      shadowOffset: { width: 0, height: 4 },
      shadowOpacity: 0.1,
      shadowRadius: 16,
    }),
  },
  headerContainer: {
    paddingHorizontal: 20,
    paddingTop: Platform.OS === 'android' ? 14 : 10,
    paddingBottom: 10,
    backgroundColor: THEME.creamWhite,
    borderBottomWidth: 1,
    borderBottomColor: THEME.sandBeige,
  },
  brandingRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  brandingLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerBackButton: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: THEME.white,
    borderWidth: 1,
    borderColor: THEME.sandBeige,
    justifyContent: 'center',
    alignItems: 'center',
  },
  brandBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.skyBlue,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  brandTag: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: THEME.oceanBlue,
  },
  ordersButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: THEME.white,
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: THEME.sandBeige,
  },
  cartButton: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: THEME.skyBlue,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  cartBadge: {
    position: 'absolute',
    top: -4,
    right: -4,
    backgroundColor: THEME.oceanBlue,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
    borderWidth: 1.5,
    borderColor: THEME.white,
  },
  cartBadgeText: {
    color: THEME.white,
    fontSize: 10,
    fontWeight: '700',
  },
  titleWrapper: {
    marginTop: 2,
  },
  titlePrimary: {
    fontSize: 24,
    fontWeight: '800',
    color: THEME.darkSlate,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  titleSubtitle: {
    fontSize: 11,
    color: THEME.mutedSlate,
    marginTop: 2,
  },
  notificationBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.skyBlue,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 8,
    marginTop: 8,
  },
  notificationText: {
    fontSize: 12,
    color: THEME.darkSlate,
    fontWeight: '600',
    marginLeft: 6,
  },
  demoNoticeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: THEME.sandBeige,
    paddingHorizontal: 16,
    paddingVertical: 6,
  },
  demoNoticeText: {
    flex: 1,
    fontSize: 10,
    fontWeight: '600',
    color: THEME.darkSlate,
  },
  categorySection: {
    paddingVertical: 10,
    backgroundColor: THEME.creamWhite,
    borderBottomWidth: 1,
    borderBottomColor: THEME.sandBeige,
  },
  categoryScroll: {
    paddingHorizontal: 20,
    gap: 8,
  },
  categoryPill: {
    paddingVertical: 7,
    paddingHorizontal: 16,
    borderRadius: 18,
    backgroundColor: THEME.white,
    borderWidth: 1,
    borderColor: THEME.sandBeige,
  },
  categoryPillActive: {
    backgroundColor: THEME.oceanBlue,
    borderColor: THEME.oceanBlue,
  },
  categoryText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.mutedSlate,
  },
  categoryTextActive: {
    color: THEME.white,
    fontWeight: '700',
  },
  scrollContent: {
    paddingBottom: 24,
  },
  sectionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  sectionOverline: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.oceanBlue,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: THEME.darkSlate,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  itemCountText: {
    fontSize: 12,
    color: THEME.mutedSlate,
    fontWeight: '500',
  },
  specialsSection: {
    marginTop: 14,
    marginBottom: 22,
  },
  specialsIndicator: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.softPeach,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    gap: 4,
  },
  specialsIndicatorText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#9C4221',
  },
  specialsScroll: {
    paddingLeft: 20,
    paddingRight: 10,
    gap: 14,
  },
  specialCard: {
    width: 250,
    backgroundColor: THEME.white,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: THEME.sandBeige,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.06,
    shadowRadius: 6,
    elevation: 2,
  },
  specialImageContainer: {
    height: 140,
    width: '100%',
    position: 'relative',
  },
  specialImage: {
    width: '100%',
    height: '100%',
  },
  specialBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: 'rgba(38, 59, 70, 0.9)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  specialBadgeText: {
    color: THEME.white,
    fontSize: 10,
    fontWeight: '700',
  },
  specialInfo: {
    padding: 14,
  },
  specialName: {
    fontSize: 15,
    fontWeight: '700',
    color: THEME.darkSlate,
    marginBottom: 4,
  },
  specialDescription: {
    fontSize: 12,
    color: THEME.mutedSlate,
    lineHeight: 16,
    marginBottom: 12,
    minHeight: 32,
  },
  specialFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: THEME.sandBeige,
    paddingTop: 8,
  },
  priceLabel: {
    fontSize: 8,
    color: THEME.mutedSlate,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  specialPrice: {
    fontSize: 14,
    fontWeight: '800',
    color: THEME.darkSlate,
  },
  specialAddButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.oceanBlue,
    paddingVertical: 6,
    paddingHorizontal: 12,
    borderRadius: 10,
    gap: 2,
  },
  specialAddButtonText: {
    color: THEME.white,
    fontSize: 12,
    fontWeight: '700',
  },
  menuSection: {
    paddingHorizontal: 20,
  },
  gridContainer: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    gap: 12,
  },
  gridCard: {
    width: '48%',
    backgroundColor: THEME.white,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: THEME.sandBeige,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 2,
    marginBottom: 4,
  },
  gridCardSoldOut: {
    opacity: 0.65,
    backgroundColor: '#F8F6F0',
  },
  gridImageContainer: {
    height: 110,
    width: '100%',
    position: 'relative',
  },
  gridImage: {
    width: '100%',
    height: '100%',
  },
  gridImageMuted: {
    opacity: 0.5,
  },
  soldOutOverlay: {
    position: 'absolute',
    inset: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.4)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  soldOutBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#E53E3E',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  soldOutText: {
    color: THEME.white,
    fontSize: 10,
    fontWeight: '700',
  },
  prepPill: {
    position: 'absolute',
    bottom: 6,
    right: 6,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    gap: 3,
  },
  prepText: {
    fontSize: 9,
    fontWeight: '600',
    color: THEME.darkSlate,
  },
  gridCardBody: {
    padding: 10,
  },
  gridCardCategory: {
    fontSize: 9,
    fontWeight: '700',
    color: THEME.oceanBlue,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  gridCardName: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.darkSlate,
    lineHeight: 16,
    marginBottom: 2,
    minHeight: 32,
  },
  gridCardSubtitle: {
    fontSize: 10,
    color: THEME.mutedSlate,
    marginBottom: 6,
  },
  gridCardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: THEME.sandBeige,
    paddingTop: 8,
  },
  demoPriceSmallLabel: {
    fontSize: 8,
    color: THEME.oceanBlue,
    fontWeight: '700',
  },
  gridPrice: {
    fontSize: 12,
    fontWeight: '800',
    color: THEME.darkSlate,
  },
  gridPriceMuted: {
    color: THEME.mutedSlate,
  },
  gridAddButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.oceanBlue,
    paddingVertical: 4,
    paddingHorizontal: 9,
    borderRadius: 8,
    gap: 2,
  },
  gridAddButtonText: {
    color: THEME.white,
    fontSize: 11,
    fontWeight: '700',
  },
  gridDisabledButton: {
    backgroundColor: THEME.sandBeige,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
  },
  gridDisabledButtonText: {
    color: THEME.mutedSlate,
    fontSize: 10,
    fontWeight: '600',
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-end',
  },
  modalSheet: {
    backgroundColor: THEME.creamWhite,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    maxHeight: '90%',
    paddingBottom: 20,
  },
  modalTopHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: 1,
    borderBottomColor: THEME.sandBeige,
  },
  modalCloseButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: THEME.white,
    justifyContent: 'center',
    alignItems: 'center',
  },
  modalHeaderTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: THEME.darkSlate,
  },
  clearCartText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#E53E3E',
  },
  modalFoodImage: {
    width: '100%',
    height: 220,
  },
  modalFoodBody: {
    padding: 20,
  },
  modalCategoryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  dishBadge: {
    backgroundColor: THEME.skyBlue,
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  dishBadgeText: {
    color: THEME.oceanBlue,
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
  },
  detailFoodName: {
    fontSize: 22,
    fontWeight: '800',
    color: THEME.darkSlate,
    marginBottom: 4,
  },
  detailFoodPrice: {
    fontSize: 18,
    fontWeight: '800',
    color: THEME.oceanBlue,
    marginBottom: 4,
  },
  demoPriceSuffix: {
    fontSize: 11,
    fontWeight: '500',
    color: THEME.mutedSlate,
  },
  detailFoodDesc: {
    fontSize: 13,
    color: THEME.darkSlate,
    lineHeight: 19,
    marginBottom: 16,
  },
  ingredientsBox: {
    backgroundColor: THEME.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: THEME.sandBeige,
    padding: 14,
    marginBottom: 20,
  },
  boxTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: THEME.mutedSlate,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    marginBottom: 8,
  },
  ingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 4,
  },
  ingText: {
    fontSize: 12,
    color: THEME.darkSlate,
  },
  detailAddBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: THEME.oceanBlue,
    paddingVertical: 14,
    borderRadius: 14,
    gap: 8,
  },
  detailAddBtnText: {
    color: THEME.white,
    fontSize: 14,
    fontWeight: '700',
  },
  detailSoldOutBtn: {
    backgroundColor: THEME.sandBeige,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
  },
  detailSoldOutBtnText: {
    color: THEME.mutedSlate,
    fontSize: 14,
    fontWeight: '700',
  },
  emptyCartBox: {
    alignItems: 'center',
    paddingVertical: 40,
    gap: 8,
  },
  emptyCartTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: THEME.darkSlate,
  },
  emptyCartSub: {
    fontSize: 12,
    color: THEME.mutedSlate,
    textAlign: 'center',
  },
  cartItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.white,
    padding: 10,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: THEME.sandBeige,
    marginBottom: 8,
  },
  cartThumb: {
    width: 48,
    height: 48,
    borderRadius: 10,
  },
  cartItemName: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.darkSlate,
  },
  cartItemUnitPrice: {
    fontSize: 11,
    color: THEME.oceanBlue,
    fontWeight: '600',
  },
  qtyControl: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.creamWhite,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: THEME.sandBeige,
  },
  qtyBtn: {
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  qtyNum: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.darkSlate,
    paddingHorizontal: 4,
  },
  deliveryBox: {
    backgroundColor: THEME.white,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: THEME.sandBeige,
    marginTop: 10,
    marginBottom: 10,
  },
  deliveryHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  selectedPill: {
    backgroundColor: '#C6F6D5',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  selectedPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#22543D',
  },
  requiredPill: {
    backgroundColor: '#FED7D7',
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: 6,
  },
  requiredPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#9B2C2C',
  },
  deliveryHelperText: {
    fontSize: 11,
    color: THEME.mutedSlate,
    marginBottom: 10,
  },
  roomSelectWrap: {
    gap: 8,
    marginBottom: 12,
  },
  roomSelectPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: THEME.creamWhite,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: THEME.sandBeige,
  },
  roomSelectPillActive: {
    borderColor: THEME.oceanBlue,
    backgroundColor: THEME.skyBlue,
  },
  roomSelectName: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.darkSlate,
  },
  roomSelectNameActive: {
    color: THEME.oceanBlue,
    fontWeight: '700',
  },
  roomErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFF5F5',
    borderColor: '#FEB2B2',
    borderWidth: 1,
    padding: 8,
    borderRadius: 8,
    marginBottom: 10,
  },
  roomErrorText: {
    flex: 1,
    fontSize: 11,
    color: '#C53030',
    fontWeight: '600',
  },
  notesInput: {
    backgroundColor: THEME.creamWhite,
    borderWidth: 1,
    borderColor: THEME.sandBeige,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 12,
    color: THEME.darkSlate,
  },
  billBox: {
    backgroundColor: THEME.white,
    padding: 14,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: THEME.sandBeige,
    marginBottom: 14,
    gap: 6,
  },
  billRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  billLabel: {
    fontSize: 12,
    color: THEME.mutedSlate,
  },
  billVal: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.darkSlate,
  },
  totalRow: {
    borderTopWidth: 1,
    borderTopColor: THEME.sandBeige,
    paddingTop: 8,
    marginTop: 4,
  },
  totalLabel: {
    fontSize: 13,
    fontWeight: '800',
    color: THEME.darkSlate,
  },
  totalVal: {
    fontSize: 15,
    fontWeight: '800',
    color: THEME.oceanBlue,
  },
  demoBillNotice: {
    fontSize: 10,
    color: THEME.mutedSlate,
    fontStyle: 'italic',
    marginTop: 4,
  },
  checkoutBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: THEME.oceanBlue,
    paddingVertical: 14,
    borderRadius: 14,
    gap: 8,
  },
  checkoutBtnPending: {
    backgroundColor: '#7A98A6',
  },
  checkoutBtnText: {
    color: THEME.white,
    fontSize: 14,
    fontWeight: '700',
  },
  confirmationCard: {
    backgroundColor: THEME.white,
    marginHorizontal: 24,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
    alignSelf: 'center',
    maxWidth: 400,
  },
  confirmedIconCircle: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: THEME.oceanBlue,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 14,
  },
  confirmHeading: {
    fontSize: 22,
    fontWeight: '800',
    color: THEME.darkSlate,
    marginBottom: 4,
  },
  orderNumber: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.oceanBlue,
    letterSpacing: 1,
    marginBottom: 10,
  },
  confirmRoomBox: {
    alignItems: 'center',
    backgroundColor: THEME.skyBlue,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 12,
    width: '100%',
    marginBottom: 12,
  },
  confirmRoomLabel: {
    fontSize: 9,
    fontWeight: '800',
    color: THEME.oceanBlue,
    letterSpacing: 1,
    marginBottom: 2,
  },
  confirmRoomVal: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.darkSlate,
    textAlign: 'center',
  },
  etaBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.sandBeige,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 10,
    gap: 6,
    marginBottom: 12,
  },
  etaText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.darkSlate,
  },
  confirmDemoDisclaimer: {
    fontSize: 11,
    color: THEME.mutedSlate,
    textAlign: 'center',
    lineHeight: 15,
    marginBottom: 18,
  },
  doneBtn: {
    backgroundColor: THEME.darkSlate,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
  },
  doneBtnText: {
    color: THEME.white,
    fontSize: 13,
    fontWeight: '700',
  },
  activeOrderCard: {
    backgroundColor: THEME.white,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: THEME.sandBeige,
    padding: 14,
    gap: 10,
  },
  orderHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  trackingBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flexWrap: 'wrap',
  },
  trackingRefreshBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    backgroundColor: THEME.skyBlue,
  },
  trackingRefreshText: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.oceanBlue,
  },
  trackingNoticeText: {
    fontSize: 10,
    fontStyle: 'italic',
    color: THEME.mutedSlate,
  },
  orderCode: {
    fontSize: 13,
    fontWeight: '800',
    color: THEME.darkSlate,
  },
  statusPill: {
    backgroundColor: THEME.skyBlue,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.oceanBlue,
  },
  orderItemsPreview: {
    fontSize: 12,
    color: THEME.darkSlate,
    lineHeight: 18,
  },
  orderSpecialNote: {
    fontSize: 11,
    fontStyle: 'italic',
    color: THEME.mutedSlate,
    marginTop: 4,
  },
  orderFooterRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: THEME.sandBeige,
    paddingTop: 8,
  },
  orderDeliveringTo: {
    fontSize: 11,
    color: THEME.mutedSlate,
    flex: 1,
    marginRight: 6,
  },
  orderPrice: {
    fontSize: 12,
    fontWeight: '800',
    color: THEME.darkSlate,
  },
  modalRefreshButton: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: THEME.skyBlue,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ordersNoticeBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 8,
    backgroundColor: THEME.skyBlue,
    borderRadius: 8,
    marginHorizontal: 18,
    marginTop: 8,
  },
  ordersNoticeText: {
    fontSize: 11,
    color: THEME.darkSlate,
    fontWeight: '500',
  },
  orderHistoryCard: {
    backgroundColor: THEME.white,
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: THEME.sandBeige,
    shadowColor: THEME.darkSlate,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
  },
  orderCardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  orderCodeBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  orderCodeText: {
    fontSize: 13,
    fontWeight: '800',
    color: THEME.darkSlate,
    letterSpacing: 0.5,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  statusBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  orderMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    paddingBottom: 6,
    borderBottomWidth: 1,
    borderBottomColor: '#F0F4F6',
  },
  orderMetaDate: {
    fontSize: 11,
    color: THEME.mutedSlate,
    fontWeight: '500',
  },
  etaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.skyBlue,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  etaPillText: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.oceanBlue,
  },
  orderItemsBox: {
    marginBottom: 8,
  },
  orderItemLine: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 2,
  },
  orderItemName: {
    fontSize: 12,
    color: THEME.darkSlate,
    fontWeight: '600',
    flex: 1,
    marginRight: 8,
  },
  orderItemQtyPrice: {
    fontSize: 11,
    color: THEME.mutedSlate,
    fontWeight: '500',
  },
  orderItemEmpty: {
    fontSize: 11,
    color: THEME.mutedSlate,
    fontStyle: 'italic',
  },
  orderCardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: '#F0F4F6',
  },
  orderTotalLabel: {
    fontSize: 11,
    color: THEME.mutedSlate,
    fontWeight: '600',
  },
  orderTotalValue: {
    fontSize: 13,
    fontWeight: '800',
    color: THEME.oceanBlue,
  },
  bottomTab: {
    flexDirection: 'row',
    backgroundColor: THEME.white,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    borderTopColor: THEME.sandBeige,
    justifyContent: 'space-around',
    alignItems: 'center',
  },
  tabItem: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    minWidth: 50,
  },
  tabLabel: {
    fontSize: 10,
    color: THEME.mutedSlate,
    marginTop: 3,
  },
  loadingContainer: {
    paddingVertical: 70,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  loadingText: {
    fontSize: 15,
    fontWeight: '700',
    color: THEME.darkSlate,
  },
  loadingSubtext: {
    fontSize: 12,
    color: THEME.mutedSlate,
  },
  errorContainer: {
    paddingHorizontal: 28,
    paddingVertical: 60,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
  },
  errorTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: THEME.darkSlate,
    textAlign: 'center',
  },
  errorMessage: {
    fontSize: 12,
    color: THEME.mutedSlate,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 320,
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.oceanBlue,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 20,
    gap: 6,
    marginTop: 8,
  },
  retryButtonText: {
    color: THEME.white,
    fontSize: 13,
    fontWeight: '700',
  },
  partialErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#FEF3C7',
    borderWidth: 1,
    borderColor: '#FDE68A',
    borderRadius: 8,
    marginHorizontal: 20,
    marginTop: 10,
    marginBottom: 4,
    paddingVertical: 8,
    paddingHorizontal: 12,
    gap: 8,
  },
  partialErrorText: {
    flex: 1,
    fontSize: 11,
    color: '#92400E',
    fontWeight: '600',
  },
  partialRetryBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    backgroundColor: '#F59E0B',
    borderRadius: 6,
  },
  partialRetryText: {
    fontSize: 11,
    color: THEME.white,
    fontWeight: '700',
  },
  emptyMenuBox: {
    paddingVertical: 40,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  emptyMenuTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: THEME.darkSlate,
    textAlign: 'center',
  },
  emptyMenuSub: {
    fontSize: 12,
    color: THEME.mutedSlate,
    textAlign: 'center',
    maxWidth: 280,
    lineHeight: 18,
  },
  checkoutErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 8,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginTop: 12,
    gap: 8,
  },
  checkoutErrorText: {
    flex: 1,
    fontSize: 12,
    color: '#991B1B',
    fontWeight: '600',
    lineHeight: 16,
  },
  orderFinancialSummary: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: THEME.sandBeige,
    paddingVertical: 8,
    marginVertical: 4,
    gap: 4,
  },
  orderFinanceRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  orderFinanceLabel: {
    fontSize: 11,
    color: THEME.mutedSlate,
  },
  orderFinanceVal: {
    fontSize: 11,
    fontWeight: '600',
    color: THEME.darkSlate,
  },
  orderEtaText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.oceanBlue,
  },
  emptyOrdersBox: {
    paddingVertical: 44,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  emptyOrdersTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: THEME.darkSlate,
    textAlign: 'center',
  },
  emptyOrdersSub: {
    fontSize: 12,
    color: THEME.mutedSlate,
    textAlign: 'center',
    maxWidth: 280,
    lineHeight: 18,
  },
  authHeaderButton: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    height: 38,
    borderRadius: 19,
    backgroundColor: THEME.white,
    borderWidth: 1,
    borderColor: THEME.sandBeige,
    gap: 4,
  },
  authHeaderButtonActive: {
    backgroundColor: THEME.skyBlue,
    borderColor: '#B6DDE9',
  },
  authHeaderName: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.oceanBlue,
    maxWidth: 60,
  },
  identityCardAuthenticated: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
    gap: 8,
  },
  identityCardAnonymous: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginBottom: 14,
    gap: 8,
  },
  identityLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  identityTitle: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.darkSlate,
  },
  identitySubtitle: {
    fontSize: 10,
    color: THEME.mutedSlate,
    marginTop: 1,
  },
  identitySwitchBtn: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#DCFCE7',
  },
  identitySwitchText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#15803D',
  },
  identitySignInBtn: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: THEME.oceanBlue,
  },
  identitySignInText: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.white,
  },
  ordersTabRow: {
    flexDirection: 'row',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 4,
    gap: 8,
    backgroundColor: THEME.creamWhite,
  },
  ordersTabItem: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 8,
    borderRadius: 10,
    backgroundColor: THEME.white,
    borderWidth: 1,
    borderColor: THEME.sandBeige,
    gap: 6,
  },
  ordersTabItemActive: {
    backgroundColor: THEME.skyBlue,
    borderColor: '#B6DDE9',
  },
  ordersTabText: {
    fontSize: 12,
    fontWeight: '600',
    color: THEME.mutedSlate,
  },
  ordersTabTextActive: {
    color: THEME.oceanBlue,
    fontWeight: '700',
  },
  ordersTabBadge: {
    backgroundColor: '#E2E8F0',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  ordersTabBadgeActive: {
    backgroundColor: THEME.oceanBlue,
  },
  ordersTabBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.mutedSlate,
  },
  ordersTabBadgeTextActive: {
    color: THEME.white,
  },
  ordersAuthStatusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 18,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: '#BBF7D0',
    borderRadius: 8,
    gap: 8,
  },
  ordersAuthStatusText: {
    fontSize: 11,
    color: '#166534',
    flex: 1,
  },
  ordersAuthStatusBtn: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: '#DCFCE7',
    borderRadius: 6,
  },
  ordersAuthStatusBtnText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#15803D',
  },
  ordersGuestNoticeBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: 18,
    marginTop: 8,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: THEME.skyBlue,
    borderWidth: 1,
    borderColor: '#B6DDE9',
    borderRadius: 8,
    gap: 8,
  },
  ordersGuestNoticeText: {
    fontSize: 11,
    color: THEME.oceanBlue,
    flex: 1,
  },
  ordersGuestSignInBtn: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    backgroundColor: THEME.oceanBlue,
    borderRadius: 6,
  },
  ordersGuestSignInBtnText: {
    fontSize: 10,
    fontWeight: '700',
    color: THEME.white,
  },
  accountPromptCard: {
    alignItems: 'center',
    paddingVertical: 36,
    paddingHorizontal: 20,
    gap: 12,
    maxWidth: 320,
  },
  accountPromptIconWrap: {
    width: 68,
    height: 68,
    borderRadius: 34,
    backgroundColor: THEME.skyBlue,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 4,
  },
  accountPromptTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: THEME.darkSlate,
    textAlign: 'center',
  },
  accountPromptSub: {
    fontSize: 12,
    color: THEME.mutedSlate,
    textAlign: 'center',
    lineHeight: 18,
  },
  accountPromptBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.oceanBlue,
    paddingVertical: 10,
    paddingHorizontal: 20,
    borderRadius: 20,
    gap: 8,
    marginTop: 6,
  },
  accountPromptBtnText: {
    fontSize: 13,
    fontWeight: '700',
    color: THEME.white,
  },
  accountLoadingBox: {
    paddingVertical: 48,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  accountLoadingText: {
    fontSize: 12,
    color: THEME.mutedSlate,
  },
  accountErrorBox: {
    paddingVertical: 36,
    paddingHorizontal: 20,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  accountErrorTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: '#DC2626',
  },
  accountErrorMsg: {
    fontSize: 12,
    color: THEME.mutedSlate,
    textAlign: 'center',
    maxWidth: 280,
  },
  accountRetryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: THEME.oceanBlue,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 16,
    gap: 6,
    marginTop: 6,
  },
  accountRetryBtnText: {
    fontSize: 12,
    fontWeight: '700',
    color: THEME.white,
  },
  roomBadgeSmall: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
  },
  roomBadgeSmallText: {
    fontSize: 10,
    color: THEME.mutedSlate,
    fontWeight: '600',
  },
  orderNoteBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FFFBEB',
    borderWidth: 1,
    borderColor: '#FEF3C7',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginBottom: 6,
  },
  orderNoteBannerText: {
    fontSize: 11,
    fontStyle: 'italic',
    color: '#92400E',
    flex: 1,
  },
  deviceReceiptsFootnote: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 8,
    paddingVertical: 12,
    justifyContent: 'center',
  },
  deviceReceiptsFootnoteText: {
    fontSize: 10,
    color: THEME.mutedSlate,
    textAlign: 'center',
    maxWidth: 300,
  },
  loginModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.55)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  loginModalCard: {
    width: '100%',
    maxWidth: 380,
    backgroundColor: THEME.white,
    borderRadius: 20,
    padding: 22,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.15,
    shadowRadius: 18,
    elevation: 8,
  },
  loginModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  loginBrandBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: THEME.skyBlue,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  loginBrandTag: {
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 1,
    color: THEME.oceanBlue,
  },
  loginCloseBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: '#F1F5F9',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loginModalTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: THEME.darkSlate,
    fontFamily: Platform.OS === 'ios' ? 'Georgia' : 'serif',
  },
  loginModalSub: {
    fontSize: 12,
    color: THEME.mutedSlate,
    marginTop: 4,
    marginBottom: 14,
    lineHeight: 17,
  },
  loginErrorBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    marginBottom: 12,
    gap: 6,
  },
  loginErrorText: {
    fontSize: 11,
    color: '#991B1B',
    fontWeight: '600',
    flex: 1,
  },
  loginInputWrap: {
    marginBottom: 12,
  },
  loginInputLabel: {
    fontSize: 11,
    fontWeight: '700',
    color: THEME.darkSlate,
    marginBottom: 4,
  },
  loginInput: {
    backgroundColor: '#F8FAFC',
    borderWidth: 1,
    borderColor: '#CBD5E1',
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
    color: THEME.darkSlate,
  },
  loginSubmitBtn: {
    backgroundColor: THEME.oceanBlue,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  loginSubmitBtnText: {
    color: THEME.white,
    fontSize: 13,
    fontWeight: '700',
  },
  loginDemoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: THEME.skyBlue,
    borderWidth: 1,
    borderColor: '#B6DDE9',
    borderRadius: 12,
    paddingVertical: 10,
    gap: 6,
    marginTop: 8,
  },
  loginDemoBtnText: {
    color: THEME.oceanBlue,
    fontSize: 12,
    fontWeight: '700',
  },
  loginCancelBtn: {
    paddingVertical: 10,
    alignItems: 'center',
    marginTop: 4,
  },
  loginCancelBtnText: {
    color: THEME.mutedSlate,
    fontSize: 11,
    fontWeight: '600',
  },
});
